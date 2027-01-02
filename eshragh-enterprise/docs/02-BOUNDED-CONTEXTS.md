# ۲. نگاشت Bounded Contextها و میکروسرویس‌ها (`Bounded Contexts`)

این سند نگاشت کامل **تمام ۲۲ ماژول بک‌اند فعلی** (`server/*`) و **تمام ۱۲ ماژول فرانت‌اند فعلی** (`src/features/*`) را به **۸ میکروسرویس مستقل `.NET 9`** تعریف می‌کند.

---

## ماتریس نگاشت کامل پروژه فعلی به معماری هدف

| # | میکروسرویس `.NET 9` | پورت پیش‌فرض | ماژول‌های فعلی `server/*` | فیچرهای فعلی `src/features/*` | Aggregate Rootها و داده‌های تحت مالکیت |
| :-: | :--- | :-: | :--- | :--- | :--- |
| **۱** | `Eshragh.Identity.Service` | `5101` | `auth`, `auth-sessions`, `bale` (webhook/callback), `sms` (OTP), `access-matrix` | `authentication` | `UserAccount`, `AuthSession`, `OtpChallenge` (۴ رقمی), `BaleChatLink`, `BaleCallbackIntent`, `BaleOneTimeMagicLink` (۶۰s/۱ بار مصرف) |
| **۲** | `Eshragh.ProfileActivity.Service` | `5102` | `state`, `activity`, `short-links` | `my-page`, `activity-registration`, `explore`, `groups`, `dashboard` | `UserProfile`, `ActivityCard` (شامل `archivedAt` و چرخه عمر), `EnvironmentItem`, `GroupProfile`, `ExploreFeedProjection` |
| **۳** | `Eshragh.SmartDossier.Service` | `5103` | `smart-dossier`, `role-skills`, `role-documents`, `catalog` | `activity-registration`, `admin` (صف احراز و کاتالوگ) | `DossierCase`, `FieldAssessment` (۲۸ فیلد استاندارد), `EvidenceRecord`, `VerificationQueueItem`, `SkillCatalogEntry` (۳۰۱ مهارت), `OwnershipChallenge` |
| **۴** | `Eshragh.Evaluation.Service` | `5104` | `evaluation-policy` | `admin` (میز ارزیابی و سیاست‌ها) | `EvaluationPolicy` (نسخه‌بندی‌شده), `SkillEvaluation` (A/B/C/D + ۴ شاخص وزن‌دار), `RenewalRecord`, `AminHistorySnapshot` (فقط داده‌های تأییدشده) |
| **۵** | `Eshragh.Gamification.Service` | `5105` | `gamification` | `gamification`, `points` | `PointLedgerEntry` (Idempotent + Reversal), `UserProgressProfile`, `Level`, `Badge`, `Mission`, `SkillRoadmap`, `OnboardingRule` (۵/۱۰/۲۰ امتیاز) |
| **۶** | `Eshragh.Communications.Service` | `5106` | `announcements`, `direct-messages`, `feedback`, `bale` (outbox) | `notifications`, `direct`, `admin` (اطلاعیه‌ها و بازخوردها) | `SystemAnnouncement`, `UnifiedNotification`, `DirectConversation`, `DirectMessage`, `SupportTicket` (`/mine`), `BaleOutboxMessage` |
| **۷** | `Eshragh.HubServices.Service` | `5107` | `hub-services` | `services`, `admin` (خدمات اشراق هاب) | `HubService` (۹ فضا و خدمت اشراق هاب), `ServiceReservationRequest` |
| **۸** | `Eshragh.AdminOps.Service` | `5108` | `admin`, `ai-models`, `diagnostics`, `ops` | `admin` (نمای کلی، تنظیمات، پایش) | `AuditLogEntry`, `AiProviderConfig`, `SystemDiagnosticEvent`, `AdminOverviewReadModel` |

---

## قوانین مالکیت داده و مرز سرویس‌ها

1. **عدم اشتراک دیتابیس (Database-per-Service در فاز ۳)**: هیچ میکروسرویسی اجازه خواندن مستقیم جدول‌های میکروسرویس دیگر را ندارد؛ ارتباطات فقط از طریق REST قراردادی یا Integration Events انجام می‌شود.
2. **یکتایی مرجع حقیقت (`Source of Truth`)**:
   - وضعیت `archivedAt` کارت در `ProfileActivity.Service` نگهداری می‌شود و اکسپلور و گیمیفیکیشن از طریق رویداد `ActivityCardArchived` / فیلتر صریح آن را پنهان می‌کنند.
   - وضعیت نهایی تأیید هر فیلد فقط در `SmartDossier.Service` و با تصمیم کارشناس انسانی ثبت می‌شود.
   - تاریخچه امتیازات و لغو امتیاز (`reversal`) فقط از طریق `Gamification.Service` انجام می‌شود.
3. **پاسخ‌گویی سریع بدون وابستگی حلقوی (`Zero Circular Dependencies`)**:
   - در عملیات حذف کارت، کلاینت/ارکستراتور رویداد `ActivityCardDeleted` را منتشر می‌کند (یا در فاز ۱–۲ `DELETE /api/v1/dossiers/cards/{cardId}` و `POST /api/v1/gamification/activity-card-deleted` را به‌صورت Idempotent فراخوانی می‌کند).
