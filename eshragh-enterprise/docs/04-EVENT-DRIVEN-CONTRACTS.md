# ۴. قراردادهای معماری رویدادمحور (`Event-Driven Contracts`)

در فاز ۱ این رویدادها به‌صورت Strongly-Typed Records در پروژه `Eshragh.BuildingBlocks.Contracts` تعریف شده‌اند تا در فاز ۳ بدون تغییر قرارداد به **RabbitMQ + MassTransit + Transactional Outbox** متصل شوند.

---

## ماتریس رویدادهای یکپارچه‌سازی (`Integration Events`)

| نام رویداد | تولیدکننده | مصرف‌کنندگان | کلید Idempotency |
| :--- | :--- | :--- | :--- |
| `UserRegistered` | `Identity.Service` | `Gamification`, `Communications`, `AdminOps` | `UserRegistered::{userId}` |
| `ProfileCompleted` | `ProfileActivity.Service` | `Gamification` | `ProfileCompleted::{userId}` |
| `ActivityCardPublished` | `ProfileActivity.Service` | `SmartDossier`, `Gamification`, `AdminOps` | `ActivityCardPublished::{cardId}` |
| `ActivityCardArchived` | `ProfileActivity.Service` | `Gamification`, `AdminOps` | `ActivityCardArchived::{cardId}::{occurredAt}` |
| `ActivityCardDeleted` | `ProfileActivity.Service` | `SmartDossier`, `Gamification`, `Communications`, `AdminOps` | `ActivityCardDeleted::{cardId}` |
| `VerificationFieldDecided` | `SmartDossier.Service` | `ProfileActivity`, `Evaluation`, `Gamification`, `Communications`, `AdminOps` | `VerificationFieldDecided::{caseId}::{fieldKey}::{decisionVersion}` |
| `PerformanceEvaluated` | `Evaluation.Service` | `Gamification`, `ProfileActivity`, `Communications` | `PerformanceEvaluated::{caseId}::{evaluationId}` |
| `AnnouncementPublished` | `Communications.Service` | `Identity` (دکمه شیشه‌ای بله), `AdminOps` | `AnnouncementPublished::{announcementId}` |
| `DirectMessageSent` | `Communications.Service` | `Identity` (اعلان بله با دکمه شیشه‌ای) | `DirectMessageSent::{messageId}` |
| `SupportTicketCreated` | `Communications.Service` | `AdminOps` | `SupportTicketCreated::{ticketId}` |

---

## نمونه Payload استاندارد

```json
{
  "eventId": "evt_01J9XK2M...",
  "eventType": "VerificationFieldDecided",
  "version": 1,
  "occurredAtUtc": "2026-12-31T05:15:00Z",
  "correlationId": "corr_8f2a1d...",
  "idempotencyKey": "VerificationItemApproved::case-101::skills",
  "payload": {
    "caseId": "case-101",
    "activityCardId": "card-101",
    "userId": "user-09112713098",
    "fieldKey": "skills",
    "decision": "verified_by_human",
    "reviewerId": "specialist-01",
    "reviewerNote": "نمونه صوتی بررسی و اصالت اجرا تأیید شد.",
    "policyVersion": 3
  }
}
```

## الگوی Transactional Outbox (فاز ۳)
برای جلوگیری از ناهماهنگی بین ثبت داده در دیتابیس و ارسال رویداد به RabbitMQ:
1. تغییر دامنه و رکورد رویداد در جدول `outbox_messages` داخل **یک تراکنش PostgreSQL** ذخیره می‌شوند.
2. پردازشگر پس‌زمینه (`MassTransit EF Outbox`) رکوردها را با تضمین `At-Least-Once` ارسال می‌کند.
3. هر مصرف‌کننده با بررسی `idempotencyKey` در جدول `inbox_messages` پردازش دقیقاً یک‌باره (`Effectively Once`) را تضمین می‌کند.
