# مستند تصمیم‌های محصول و فرایندی سامانه اشراق (Product Decision Records — Group 3)

این سند وضعیت فعلی کد، شواهد مستخرج از مخزن، پرسش‌های باز، گزینه‌های پیشنهادی و وضعیت تأیید ۸ حوزه محصولی و فرایندی را بدون حدس‌زدن تصمیم محصول ثبت می‌کند. تمامی مواردی که فاقد تصمیم رسمی و مصوب مالک محصول/حقوقی هستند با وضعیت `approvalStatus: blocked` ثبت شده‌اند و هیچ تغییر schema یا حذف داده بدون تأیید رسمی انجام نشده است.

---

## PD-001: هویت و اطلاعات حساس (ایرانی/غیرایرانی، شاهکار، نگهداری و حذف)

- **decisionId**: `PD-001`
- **topic**: هویت و اطلاعات حساس (مسیر ایرانی/غیرایرانی، کد ملی و کد یکتای اتباع، شاهکار و fallback، اعتراضات، نگهداری و anonymize)
- **currentBehavior**:
  - در `src/types/user.ts` نوع `Nationality = 'iranian' | 'foreign'` و `IdentifierType = 'national_code' | 'unique_foreign_code'` تعریف شده است و فیلدهای `shahkarVerified`، `shahkarTrackingId` و `shahkarMode?: 'live' | 'sandbox'` در `UserProfile` ذخیره می‌شوند.
  - در `server/auth/shahkar-router.ts` مسیر `POST /api/auth/verify-shahkar` اعتبارسنجی فرمت کد ملی ایرانی (`isValidIranianNationalCode`) و کد یکتای اتباع (`isValidForeignUniqueCode`) را انجام می‌دهد و در صورت نبود `SHAHKAR_API_URL`، سرویس شاهکار در production با `shahkarConfigured: false` گزارش می‌شود.
  - فیلدهای تکراری در انواع مختلف (`identifierValue` در `UserProfile`، `nationalCode` در `src/types/admin.ts` و `userNationalCode` در `src/types/evaluation-policy.ts`) بدون یکتاسازی یا رمزنگاری ستونی ذخیره می‌شوند.
  - سیاست نگهداری (retention)، anonymize/حذف پس از پایان دوره نگهداری، الزام بارگذاری سند هویتی برای اتباع/fallback شاهکار، و گردش‌کار اعتراض (appeals) تعریف رسمی در کد ندارد.
- **evidence**:
  - `src/types/user.ts` (`Nationality`, `IdentifierType`, `UserProfile`)
  - `server/auth/shahkar-router.ts` (`createShahkarRouter`, `isValidIranianNationalCode`, `isValidForeignUniqueCode`)
  - `src/types/admin.ts` (`nationalCode`, `shahkarMatched`, `shahkarTrackingId`)
  - `src/types/evaluation-policy.ts` (`userNationalCode`, `authShahkarFallbackNotice`, `authShahkarDocUploadLabel`)
  - خروجی `/api/health` در production: `shahkarConfigured: false`
- **openQuestion**:
  1. آیا ثبت‌نام اتباع غیرایرانی الزام بارگذاری مدرک هویتی دارد یا کد یکتای فراجا کافی است؟
  2. در صورت قطع یا عدم تطابق شاهکار (fallback)، چه مرجعی مسئول بررسی دستی و رسیدگی به اعتراضات (appeals) است؟
  3. مدت نگهداری `national_code` / `unique_foreign_code` و اسناد هویتی چقدر است و پس از اتمام، داده باید حذف فیزیکی شود یا anonymize/hash؟
  4. آیا باید فیلدهای تکراری `nationalCode` و `userNationalCode` به یک کلید مرجع واحد در لایه هویت نگاشت شوند؟
- **proposedOptions**:
  - **گزینه الف**: نگهداری کد ملی/کد یکتا فقط به صورت یکتا در جدول هویت با رمزنگاری/هش جست‌وجوپذیر، fallback شاهکار با صف بررسی کارشناس هویتی + SLA رسیدگی به اعتراض، و سیاست retention مشخص (مثلاً ۳ سال پس از غیرفعالی + anonymize).
  - **گزینه ب**: الزام شاهکار زنده برای ایرانیان و بارگذاری مدرک الزامی برای اتباع، بدون امکان ورود fallback بدون تأیید کارشناس.
- **selectedOption**: `null` (نیازمند تصمیم رسمی مالک محصول، حقوقی و امنیت اطلاعات)
- **owner**: مالک محصول + واحد حقوقی/امنیت اطلاعات اشراق
- **approvalStatus**: `blocked`
- **implementationImpact**: یکسان‌سازی `identifierValue`، پیاده‌سازی صف appeals، سیاست retention job و کنترل دسترسی PII در APIهای ادمین.
- **migrationImpact**: نیازمند migration نسخه‌دار برای یکتاسازی ستون‌های PII و افزودن جدول `identity_appeals` و `pii_retention_policy` (فعلاً هیچ migration ایجاد نشده است).
- **rollbackPlan**: پشتیبان‌گیری کامل SQLite پیش از مهاجرت، اجرای dual-read در بازه گذار و امکان بازگشت به فیلدهای فعلی بدون حذف ستون‌های قدیمی تا تأیید نهایی.

---

## PD-002: رضایت و تعهد کاربر (تعهدنامه رسمی و نسخه‌بندی)

- **decisionId**: `PD-002`
- **topic**: رضایت و تعهد کاربر (متن رسمی تعهدنامه، محل نمایش، اجباری/اختیاری بودن، ثبت نسخه و رفتار تغییر متن)
- **currentBehavior**:
  - در `src/types/user.ts` تنها یک فیلد بولی `acceptedTerms: boolean` روی `UserProfile` وجود دارد.
  - نسخه متن تعهدنامه (`termsVersion`)، زمان دقیق پذیرش (`acceptedAt`)، شناسه سیاست (`policyVersion`) و متن حقوقی رسمی مصوب در دیتابیس ذخیره نمی‌شوند.
  - در صورت ویرایش متن تعهدنامه، مکانیزم درخواست پذیرش مجدد (re-consent gate) وجود ندارد.
- **evidence**:
  - `src/types/user.ts` (فیلد `acceptedTerms: boolean`)
  - نبود جدول `user_consents` یا رکورد نسخه‌دار تعهدنامه در `server/database/schema.ts` و `server/database/migrations.ts`
- **openQuestion**:
  1. متن رسمی و حقوقی مصوب تعهدنامه و سیاست حریم خصوصی اشراق چیست؟
  2. محل نمایش اجباری کجاست (ثبت‌نام اولیه، پیش از ارسال مدارک احراز، یا هر دو)؟
  3. در صورت تغییر متن تعهدنامه، آیا ادامه استفاده از سامانه باید تا پذیرش نسخه جدید متوقف شود یا صرفاً اعلان نمایش داده شود؟
- **proposedOptions**:
  - **گزینه الف (پیشنهاد فنی Schema بدون متن حقوقی)**: افزودن جدول `user_consents(id, user_id, consent_type, policy_version, accepted_at, ip_hash, user_agent_short)` و نمایش gate پذیرش مجدد هنگام افزایش `major` نسخه سیاست.
  - **گزینه ب**: ثبت نسخه سیاست روی `account_state` و نمایش اعلان غیرمسدودکننده برای تغییرات جزئی (`minor`) و مسدودکننده برای تغییرات اساسی (`major`).
- **selectedOption**: `null` (متن حقوقی رسمی ارائه نشده است؛ هیچ متن حقوقی اختراع نشد)
- **owner**: مالک محصول + واحد حقوقی
- **approvalStatus**: `blocked`
- **implementationImpact**: افزودن UI نمایش متن مصوب، endpoint ثبت رضایت نسخه‌دار و middleware/guard بررسی آخرین نسخه پذیرفته‌شده.
- **migrationImpact**: افزودن جدول `user_consents` از طریق migration جدید (بدون تغییر مخرب روی `acceptedTerms` موجود).
- **rollbackPlan**: حفظ سازگاری با `acceptedTerms: boolean` و غیرفعال‌سازی re-consent gate از طریق feature flag در صورت بروز خطا.

---

## PD-003: قواعد ارزیابی (فرمول نمره، وزن‌ها، آستانه‌ها و تبدیل ساعت/روز)

- **decisionId**: `PD-003`
- **topic**: قواعد ارزیابی (فرمول نمره، وزن معیارها، role-specific rules، آستانه‌ها، rounding، تبدیل ساعت و روز، اعتبار زمانی و مالک تغییر policy)
- **currentBehavior**:
  در کد فعلی **سه مجموعه آستانه و فرمول مجزا** وجود دارد که بدون تصمیم رسمی ادغام نشده‌اند:
  1. **موتور ارزیابی مهارت عمومی (`src/lib/skill-evaluation.ts`)**:
     - Rubric v2 با ۴ معیار وزنی: کمیت (25)، کیفیت (15)، محتوا (30)، محیط (30)؛ مجموع 100 (نسخه legacy v1 برابر 25/25/25/25 بود).
     - گرد کردن: `Math.round` روی هر معیار پیش از جمع.
     - آستانه سطح‌بندی (`suggestGradeFromScore`): `A >= 85`، `B >= 70`، `C >= 50`، `D < 50`.
     - اعتبار زمانی: فرمول `baseDays + (score - minScore) * bonusPerPoint` تا سقف `maxDays`.
  2. **سیاست ارزیابی امین و توزیعگر (`src/types/evaluation-policy.ts` و `server/evaluation-policy/router.ts`)**:
     - آستانه سطح‌بندی (`EvaluationPolicyConfig.gradeThresholds` و `DistributorEvalConfig.levelThresholds`): `D (رد) <= 40`، `C: 41..60`، `B: 61..80`، `A: 81..100`.
     - ساعات ماهانه: حداقل `60`، سقف `180`، پنجره تجمعی `3` ماهه با `enableCarryOver: true`.
     - روزهای امین به ازای گزارش توزیعگر: `A = 5`، `B = 3`، `C = 1`، سقف `90` روز به ازای هر فعالیت، چرخه ارزیابی `3` ماهه.
     - مالک تغییر در کد فعلی: مدیران دارای دسترسی `admin` در مسیرهای `/api/evaluation-policy/*`.
  3. **پرونده هوشمند (`src/types/smart-dossier.ts` و `server/smart-dossier/router.ts`)**:
     - ۴ معیار وزنی `content`، `medium`، `quality`، `impact` با قابلیت `SkillWeightOverride` در سطح `base` / `role` / `skill` و ثبت تاریخچه `WeightChangeAuditEntry`.
     - آستانه رد (`SmartDossierLevelThresholds`): `rejectMax: 40` (0..40 سطح د).
- **evidence**:
  - `src/lib/skill-evaluation.ts` (`CURRENT_CRITERIA_MAX`, `LEGACY_CRITERIA_MAX`, `suggestGradeFromScore`)
  - `src/types/evaluation-policy.ts` (`EvaluationPolicyConfig`, `DistributorEvalConfig`)
  - `src/types/smart-dossier.ts` (`WeightedCriteriaWeights`, `SkillWeightOverride`, `SmartDossierLevelThresholds`)
  - `src/lib/skill-evaluation.test.ts` (تست rubric v1 و v2)
- **openQuestion**:
  1. آستانه رسمی واحد کدام است: `85/70/50` (`skill-evaluation.ts`) یا `81/61/41` (`evaluation-policy.ts` و `smart-dossier.ts`) یا هر دو برای دو دامنه مجزا باقی بمانند؟
  2. قاعده rounding رسمی چیست (`Math.round` روی هر معیار یا روی جمع نهایی یا `floor`)؟
  3. آیا تغییر policy ارزیابی باید فقط در اختیار `root_admin` (توسعه‌دهنده/مدیر کل) باشد یا هر `admin`؟
  4. مثال‌های عددی رسمی (Golden Test Vectors) برای تبدیل نمره -> سطح -> ساعت -> روز امین و مدت اعتبار چیست؟
- **proposedOptions**:
  - **گزینه الف**: همگرا کردن همه موتورها روی یک Policy Engine نسخه‌دار واحد با آستانه مصوب (مثلاً `81/61/41`) و حفظ `rubricVersion` برای سوابق تاریخی.
  - **گزینه ب**: جداسازی رسمی دو سیاست (ارزیابی مهارتی فردی با `85/70/50` در برابر سیاست امین/توزیعگر با `81/61/41`) با مستندسازی دقیق مرز هرکدام در UI و API.
- **selectedOption**: `null` (هیچ ادغامی بدون تأیید مالک محصول انجام نشد)
- **owner**: مالک محصول + کمیته ارزیابی اشراق
- **approvalStatus**: `blocked`
- **implementationImpact**: یکپارچه‌سازی فرمول‌ها، افزودن Golden Test Vectors، و محدودسازی دسترسی ویرایش policy به نقش مصوب.
- **migrationImpact**: افزودن `policy_version` روی تمام رکوردهای ارزیابی جدید بدون دست‌کاری نمرات تاریخی ثبت‌شده.
- **rollbackPlan**: نگهداری `rubricVersion` و `policyVersion` در رکوردها برای بازتولید دقیق محاسبات نسخه قبلی در هر زمان.

---

## PD-004: چرخه Claim و Evidence (مدارک، بررسی، audit trail و سازگاری)

- **decisionId**: `PD-004`
- **topic**: چرخه کامل Claim و Evidence (ثبت ادعا، انواع مدرک مجاز، مالکیت مدرک، بررسی اولیه، تأیید/رد/اصلاح، نقش بازبین، audit trail، retention و rollback)
- **currentBehavior**:
  - بارگذاری مدارک نقش در `server/role-documents/router.ts` انجام می‌شود: بررسی Same-Origin، احراز نشست پیامکی، محدودیت MIME (`application/pdf`, `image/png`, `image/jpeg`, `image/webp`)، بررسی magic-byte signature (`hasValidRoleDocumentSignature`)، حداکثر حجم `10MB` و پاکسازی نام فایل.
  - پرونده‌های هوشمند در `server/smart-dossier/router.ts` مراحل `initial-verify` و `evaluate` دارند.
  - در گیمیفیکیشن (`src/gamification/skill-roadmap-engine.ts`) چرخه `submitted_for_review` -> `approved | needs_revision | rejected` پیاده‌سازی شده است.
  - سیاست retention مدارک بارگذاری‌شده، حذف فیزیکی فایل پس از رد/انقضا، و audit trail یکپارچه بین `role-documents`، `smart-dossier` و `state` هنوز قرارداد مصوب واحد ندارد.
- **evidence**:
  - `server/role-documents/router.ts` و `server/role-documents/router.test.ts`
  - `server/smart-dossier/router.ts` (`/cases/:id/initial-verify`, `/cases/:id/evaluate`)
  - `src/gamification/skill-roadmap-engine.ts` (`submitSkillRoadmapMission`, `reviewSkillRoadmapMission`)
- **openQuestion**:
  1. آیا فایل‌های ویدئویی/صوتی یا لینک‌های خارجی نیز جزو evidence رسمی در `role-documents` پذیرفته می‌شوند یا فقط PDF/تصویر؟
  2. مدت نگهداری فایل‌های مدرک پس از تأیید، رد یا حذف فعالیت چقدر است؟
  3. چه نقش‌هایی (کارشناس رسمی، ارزیاب سطح الف، مدیر کل) حق تأیید اولیه، رد نهایی یا بازگشت (rollback) تصمیم را دارند؟
  4. نحوه نگاشت داده‌های قدیمی (`profileCards` بدون ساختار claim/evidence مجزا) چگونه باشد؟
- **proposedOptions**:
  - **گزینه الف**: تعریف جدول‌های نسخه‌دار `skill_claims`، `claim_evidences` و `claim_decision_audit` با state machine صریح (`draft -> submitted -> initial_verified -> approved | needs_revision | rejected -> revoked`) و نگهداری لینک به `cardId` قدیمی.
  - **گزینه ب**: تثبیت `smart-dossier` به عنوان منبع واحد claim/evidence و اتصال مستقیم `role-documents` به آن با جدول audit مشترک.
- **selectedOption**: `null`
- **owner**: مالک محصول + تیم ارزیابی و احراز
- **approvalStatus**: `blocked`
- **implementationImpact**: یکپارچه‌سازی جریان ارسال مدرک، تاریخچه تصمیم، کنترل دسترسی بازبین و سیاست پاکسازی فایل‌های منقضی.
- **migrationImpact**: نیازمند migration نسخه‌دار، برنامه backup پیش از اجرا، backfill غیرمخرب برای پرونده‌های قدیمی و اسکریپت rollback بدون حذف فایل‌های موجود.
- **rollbackPlan**: حفظ ساختار `role_documents` و `account_state` فعلی به صورت read-compatible و بازگشت به مسیر فعلی در صورت بروز خطا در مهاجرت.

---

## PD-005: قوانین Explore و Eligibility (آفرینشگر در برابر توزیعگر و شمارنده‌ها)

- **decisionId**: `PD-005`
- **topic**: Explore و eligibility (منبع authoritative شمارنده‌ها، فعال در برابر آرشیوشده، احرازشده در برابر self-declared، معیار نمایش creator و distributor)
- **currentBehavior**:
  - پس از اصلاح گروه اول، کارت‌های دارای `archivedAt` از `listPublicExploreFeed`، `listPublicExploreProfiles` (`server/database/core.ts`)، `ExplorePage.tsx` و `MyPage.tsx` حذف شده‌اند، اما همچنان در `getAccountState` برای سوابق محفوظ هستند.
  - در `ExplorePage.tsx`، کارت‌های خوداظهاری (self-declared) و کارت‌های احرازشده هر دو می‌توانند در فید عمومی نمایش داده شوند و فیلتر `creator` / `distributor` بر اساس برچسب نقش کارت (`inferFilterGroupsFromCard`) و محیط‌های ثبت‌شده است.
  - هنوز قانون رسمی محصولی برای حداقل شواهد نمایش عمومی، جداسازی شمارنده کنشگران احرازشده از self-declared، و رفتار کارت‌های ناقص در تب‌های Explore تصویب نشده است.
- **evidence**:
  - `server/database/core.ts` (`listPublicExploreFeed`, `listPublicExploreProfiles`)
  - `src/features/explore/ExplorePage.tsx` (`inferFilterGroupsFromCard`, `ownItems`, `dbOtherItems`)
  - `server/database/core.test.ts` (تست حذف `archivedAt` از Explore عمومی)
- **openQuestion**:
  1. آیا کارت‌های self-declared (تأییدنشده) باید در Explore عمومی نمایش داده شوند یا فقط با برچسب واضح «خوداظهاری» یا اصلاً تا پیش از بررسی اولیه پنهان بمانند؟
  2. معیار دقیق و رسمی نمایش و شمارش `creator` (آفرینشگر) و `distributor` (توزیعگر) چیست (آیا صرف ادعا کافی است یا حداقل یک محیط/نمونه‌کار احرازشده لازم است)؟
  3. منبع authoritative شمارنده‌های Explore کدام است (کوئری مستقیم SQLite سمت سرور یا محاسبه کلاینت)؟
  4. رفتار کارت‌های ناقص (بدون لینک یا بدون توضیح کافی) در Explore چیست؟
- **proposedOptions**:
  - **گزینه الف**: محاسبه authoritative تمام شمارنده‌ها سمت سرور، نمایش کارت‌های فعالِ تکمیل‌شده با تفکیک واضح برچسب `احرازشده` در برابر `خوداظهاری`، و مخفی‌سازی کارت‌های ناقص تا تکمیل حداقل شواهد.
  - **گزینه ب**: نمایش عمومی صرفاً برای کارت‌های دارای حداقل یک محیط یا مهارت احرازشده (و نمایش کارت‌های self-declared فقط برای صاحب کارت و کارشناسان).
- **selectedOption**: `null` (الگوریتم جدید بدون تصمیم رسمی اختراع نشد)
- **owner**: مالک محصول
- **approvalStatus**: `blocked`
- **implementationImpact**: افزودن endpoint شمارنده authoritative در سرور و اعمال فیلتر eligibility مصوب روی `listPublicExploreFeed` و تب‌های `ExplorePage.tsx`.
- **migrationImpact**: بدون تغییر مخرب schema؛ در صورت نیاز، افزودن ستون/ایندکس `visibility_status` روی کارت‌ها در migration آینده.
- **rollbackPlan**: بازگشت به فیلتر فعلی (`!card.archivedAt`) بدون از دست رفتن هیچ داده‌ای.

---

## PD-006: آدرس و کد مرکز (مرکز خدمات / حوزه)

- **decisionId**: `PD-006`
- **topic**: آدرس و مرکز (هدف ثبت آدرس، اجباری/اختیاری بودن، مالک داده، نگهداری، منبع معتبر `centerCode`، اعتبارسنجی و تغییر محل)
- **currentBehavior**:
  - در `UserProfile` (`src/types/user.ts`) تنها فیلد `province: string` و وضعیت حوزوی (`seminaryStatus`, `seminaryLevel`, `seminaryDegreeStatus`) ذخیره می‌شود.
  - فیلدهای ساختاریافته `address`، `postalCode` و `centerCode` (کد مرکز خدمات حوزه یا مرکز آموزشی معتبر) و مرجع اعتبارسنجی آن در دیتابیس و API تعریف نشده‌اند.
- **evidence**:
  - `src/types/user.ts` (`UserProfile`)
  - نبود فیلدهای `address` یا `centerCode` در `server/database/schema.ts`
- **openQuestion**:
  1. هدف عملیاتی ثبت آدرس دقیق (پستی/محلی) چیست (ارسال مرسوله، اتصال به شبکه محلی/مسجد، یا احراز سکونت) و آیا اختیاری است یا اجباری؟
  2. منبع معتبر `centerCode` کدام سامانه است (مرکز خدمات حوزه، مدیریت حوزه‌های علمیه، یا جدول داخلی مصوب) و نحوه اعتبارسنجی آن چیست؟
  3. در صورت تغییر محل سکونت یا مرکز حوزوی کاربر، تاریخچه محل قبلی باید حفظ شود یا بازنویسی؟
  4. مدت نگهداری اطلاعات آدرس و مالک دسترسی به آن کیست؟
- **proposedOptions**:
  - **گزینه الف**: نگهداری آدرس به صورت اختیاری در جدول جداگانه PII با دسترسی محدود به کاربر و ادمین مجاز، و اعتبارسنجی `centerCode` در برابر جدول مرجع `reference_centers` قابل مدیریت توسط سوپرادمین.
  - **گزینه ب**: بسنده‌کردن به استان/شهرستان در پروفایل عمومی و دریافت آدرس دقیق فقط در لحظه ثبت درخواست خدمات خاص (مانند مسیرهای خدمات).
- **selectedOption**: `null`
- **owner**: مالک محصول + واحد عملیات/مرکز خدمات
- **approvalStatus**: `blocked`
- **implementationImpact**: طراحی فرم پروفایل، جدول مرجع مراکز و کنترل دسترسی داده مکانی.
- **migrationImpact**: افزودن ستون‌ها یا جدول `user_location_records` و `reference_centers` از طریق migration جدید پس از تصویب.
- **rollbackPlan**: عدم تغییر `province` فعلی؛ حذف یا غیرفعال‌سازی فیلدهای جدید بدون اثر روی داده‌های موجود.

---

## PD-007: پرداخت و سامانه‌های بیرونی (امکان‌سنجی و Blocker Register)

- **decisionId**: `PD-007`
- **topic**: پرداخت و سامانه‌های بیرونی (درگاه/ارائه‌دهنده، قرارداد، رضایت، تسویه و تطبیق، استرداد، پشتیبانی، fallback و نگهداری داده مالی)
- **currentBehavior**:
  - در کد فعلی (`src/types/evaluation-policy.ts` و `server/evaluation-policy/router.ts`) تنها مدل ثبت مدیریتی `AminPaymentRecord` (`aminDays`, پرداخت/تخصیص روزهای امین) وجود دارد و **هیچ اتصال زنده (integration) به درگاه پرداخت (PSP)، سامانه بانکی یا سامانه تسویه بیرونی پیاده‌سازی نشده است**.
  - در گیمیفیکیشن (`src/gamification/seed.ts`) مسیرهای خدمات (بیمه، شهریه تکریمی) دارای state machine هشت‌مرحله‌ای هستند که پس از تکمیل شروط گیمیفیکیشن در وضعیت `gamification_completed` متوقف می‌شوند و هیچ تأیید یا پرداخت خودکاری انجام نمی‌دهند.
- **evidence**:
  - `src/types/evaluation-policy.ts` (`AminPaymentRecord`)
  - `server/evaluation-policy/router.ts` (`/amin-summary`, `/amin-payment`)
  - `tests/gamification.verify.ts` (سناریو ۱۱: تفکیک کامل گیمیفیکیشن از تأیید/فعال‌سازی خدمت رسمی)
- **openQuestion** (Blocker Register برای هرگونه اتصال مالی/بیرونی):
  1. **Provider و قرارداد**: ارائه‌دهنده رسمی پرداخت/تسویه (شاپرک/PSP یا سامانه داخلی مرکز خدمات) و قرارداد حقوقی/فنی کدام است؟
  2. **Consent**: متن رضایت مالی و قوانین استرداد مصوب چیست؟
  3. **Reconciliation & Refund**: چرخه تطبیق روزانه (reconciliation)، رفع مغایرت و فرایند استرداد (refund) با چه SLA و مسئولیتی انجام می‌شود؟
  4. **Fallback & Error Ownership**: در صورت timeout یا خطای درگاه/سامانه بیرونی، مسئولیت پیگیری و حالت fallback چیست؟
  5. **نگهداری داده مالی**: مدت نگهداری قانونی اسناد مالی و الزامات امنیتی (PCI/شاپرک) چیست؟
- **proposedOptions**:
  - **گزینه الف**: حفظ وضعیت فعلی (ثبت گزارش مدیریتی و خروجی تسویه آفلاین برای مرجع رسمی) تا زمان امضای قرارداد رسمی و تعیین SLAهای مالی.
  - **گزینه ب**: طراحی لایه adapter پرداخت با جدول ledger غیرقابل ویرایش (append-only) و job تطبیق روزانه، تنها پس از دریافت مستندات رسمی provider و تأیید حقوقی/مالی.
- **selectedOption**: `null` (هیچ integration جدیدی ایجاد نشد)
- **owner**: مالک محصول + واحد مالی + واحد حقوقی
- **approvalStatus**: `blocked`
- **implementationImpact**: مسدود تا تعیین provider و قرارداد رسمی؛ پس از تصویب، نیازمند سرویس پرداخت مجزا، webhook امضاشده و پنل مغایرت‌گیری.
- **migrationImpact**: نیازمند جداول مالی append-only (`payment_intents`, `payment_transactions`, `reconciliation_runs`) پس از تصویب.
- **rollbackPlan**: عدم فعال‌سازی درگاه و بازگشت به ثبت دستی/آفلاین `AminPaymentRecord`.

---

## PD-008: لوگو و دارایی‌های گرافیکی رسمی (منبع، مجوز، Dark/Light و مالک تأیید)

- **decisionId**: `PD-008`
- **topic**: لوگو و دارایی‌های رسمی (منبع رسمی، مجوز/license، نسخه dark/light، اندازه‌ها، محل استفاده و مالک تأیید نهایی)
- **currentBehavior**:
  فهرست کامل دارایی‌های گرافیکی فعلی موجود در `public/`:
  - **لوگو و آیکون‌های برنامه**:
    - `public/assets/logo-eshragh.svg` (8,759 bytes)
    - `public/assets/title-eshragh.png` (23,917 bytes)
    - `public/favicon.ico` (4,930 bytes)
    - `public/icons/icon.svg` (116,856 bytes)
    - `public/icons/favicon-16.png` (767 bytes), `public/icons/favicon-32.png` (1,553 bytes)
    - `public/icons/apple-touch-icon.png` (17,176 bytes)
    - `public/icons/icon-192.png` (18,988 bytes), `public/icons/icon-512.png` (87,525 bytes)
    - `public/icons/icon-maskable-192.png` (13,521 bytes), `public/icons/icon-maskable-512.png` (62,402 bytes)
  - **فایل‌های غیررسمی/مرجع طراحی موجود در `public/assets/aistudio/`** (شامل mockupهای اینستاگرام و تصاویر مرجع بدون سند مالکیت/مجوز):
    - `public/assets/aistudio/10-_____-_____99730280.md`
    - `public/assets/aistudio/images_989b49c4.jpg`
    - `public/assets/aistudio/image_d4851ffb.png`
    - `public/assets/aistudio/instagram-direct-messages-interface-mockup-600w-2752658829_1dd81bac.webp`
    - `public/assets/aistudio/instagram-dms-1400x825_c54220fc.jpg`
  - نسخه تفکیک‌شده `dark/light` رسمی، سند مجوز (license) و فهرست تاییدشده محل استفاده در مخزن ثبت نشده است.
- **evidence**:
  - محتویات `public/assets/`, `public/icons/`, `public/manifest.webmanifest`
- **openQuestion**:
  1. منبع رسمی و فایل مرجع تأییدشده لوگوی اشراق (و نشان‌های رسمی همکار مانند مرکز خدمات حوزه) کدام است؟
  2. آیا نسخه مجزای `dark` و `light` و ابعاد استاندارد (header، splash، PWA، ایمیل/ربات) تأیید شده است؟
  3. آیا فایل‌های داخل `public/assets/aistudio/` باید پیش از انتشار عمومی حذف شوند تا در bundle/سرویس استاتیک سرو نشوند؟
  4. مالک تأیید نهایی هویت بصری (Brand Owner) کیست؟
- **proposedOptions**:
  - **گزینه الف**: ثبت `brand-manifest.json` با منبع، مجوز و تاییدیه مالک هویت بصری، افزودن نسخه‌های رسمی `logo-light.svg` و `logo-dark.svg`، و حذف پوشه موقت `public/assets/aistudio/` از مسیر عمومی.
  - **گزینه ب**: حفظ دارایی‌های فعلی `public/icons/*` و `public/assets/logo-eshragh.svg` پس از تأیید کتبی مالک برند و پاکسازی فایل‌های مرجع `aistudio/`.
- **selectedOption**: `null` (هیچ فایل یا لوگوی بدون منبع معتبر تولید یا حذف نشد)
- **owner**: مالک محصول + واحد هویت بصری/طراحی
- **approvalStatus**: `blocked`
- **implementationImpact**: جایگزینی فایل‌های رسمی تأییدشده، تنظیم manifest/theme و حذف دارایی‌های مرجع غیررسمی از `public/`.
- **migrationImpact**: بدون اثر روی دیتابیس (`none`).
- **rollbackPlan**: بازگرداندن دارایی‌های گرافیکی قبلی از طریق git و پاکسازی کش Service Worker (`public/sw.js`).
