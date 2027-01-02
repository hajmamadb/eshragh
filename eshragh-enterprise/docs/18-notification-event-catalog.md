# کاتالوگ ۲۱ رویداد اعلان و الگوهای پیام

تمامی متن‌های پیام در `DefaultMessageTemplates` و جدول `message_templates` خارجی‌سازی شده‌اند و قبل از ارسال، متغیرهای `{{variable}}` اعتبارسنجی می‌شوند.

| رویداد | SMS | Bale | In-App | مخاطب | تأخیر | سقف Retry | الگوی پیام | کلید Idempotency |
| --- | :---: | :---: | :---: | --- | :---: | :---: | --- | --- |
| `user.registered` | - | - | ✓ | کاربر جدید | 0s | 3 | `user.registered.fa` | `user.registered::{id}::{ch}` |
| `user.otp.requested` | ✓ | ✓ | - | متقاضی ورود | 0s | 2 | `auth.otp.sms.fa` / `auth.otp.bale.fa` | `user.otp.requested::{id}::{ch}` |
| `user.otp.failed` | - | - | ✓ | مالک حساب | 0s | 2 | `user.otp.failed.fa` | `user.otp.failed::{id}::{ch}` |
| `user.login.completed` | - | - | ✓ | کاربر واردشده | 0s | 2 | `user.login.completed.fa` | `user.login.completed::{id}::{ch}` |
| `user.profile.incomplete` | - | - | ✓ | کاربر ناقص | 0s | 2 | `user.profile.incomplete.fa` | `user.profile.incomplete::{id}::{ch}` |
| `bale.login.requested` | - | ✓ | - | مالک chat_id | 0s | 2 | `bale.login.requested.fa` | `bale.login.requested::{id}::{ch}` |
| `bale.login.approved` | - | ✓ | ✓ | مالک حساب بله | 0s | 3 | `bale.login.approved.fa` | `bale.login.approved::{id}::{ch}` |
| `bale.login.rejected` | - | ✓ | - | درخواست‌دهنده | 0s | 2 | `bale.login.rejected.fa` | `bale.login.rejected::{id}::{ch}` |
| `bale.magic_link.created` | - | ✓ | - | مالک chat_id | 0s | 2 | `bale.magic-link.created.fa` | `bale.magic_link.created::{id}::{ch}` |
| `bale.magic_link.consumed` | - | - | ✓ | کاربر واردشده | 0s | 2 | `bale.magic-link.consumed.fa` | `bale.magic_link.consumed::{id}::{ch}` |
| `verification.needs_document` | - | ✓ | ✓ | مالک فعالیت | 0s | 4 | `verification.needs-document.fa` | `verification.needs_document::{id}::{ch}` |
| `verification.needs_revision` | - | ✓ | ✓ | مالک فعالیت | 0s | 4 | `verification.needs-revision.fa` | `verification.needs_revision::{id}::{ch}` |
| `verification.approved` | - | ✓ | ✓ | مالک فعالیت | 0s | 4 | `verification.approved.fa` | `verification.approved::{id}::{ch}` |
| `verification.rejected` | - | ✓ | ✓ | مالک فعالیت | 0s | 4 | `verification.rejected.fa` | `verification.rejected::{id}::{ch}` |
| `points.awarded` | - | - | ✓ | دریافت‌کننده امتیاز | 0s | 3 | `points.awarded.fa` | `points.awarded::{id}::{ch}` |
| `badge.awarded` | - | ✓ | ✓ | دریافت‌کننده نشان | 0s | 3 | `badge.awarded.fa` | `badge.awarded::{id}::{ch}` |
| `evaluation.completed` | - | ✓ | ✓ | مالک فعالیت | 0s | 3 | `evaluation.completed.fa` | `evaluation.completed::{id}::{ch}` |
| `announcement.published` | - | ✓* | ✓ | مخاطبان اطلاعیه | 0s | 4 | `announcement.published.fa` | `announcement.published::{id}::{ch}` |
| `ticket.created` | - | - | ✓ | ثبت‌کننده تیکت | 0s | 3 | `ticket.created.fa` | `ticket.created::{id}::{ch}` |
| `ticket.replied` | - | ✓ | ✓ | ثبت‌کننده تیکت | 0s | 4 | `ticket.replied.fa` | `ticket.replied::{id}::{ch}` |
| `direct.message.received` | - | - | ✓ | گیرنده پیام | 0s | 3 | `direct.message.received.fa` | `direct.message.received::{id}::{ch}` |

`*` ارسال بله برای اطلاعیه فقط زمانی انجام می‌شود که `sendViaBale=true` باشد.

## نمودار ۶: تحویل رویدادمحور اعلان‌ها

```mermaid
sequenceDiagram
    participant S as سرویس تولیدکننده
    participant R as Outbox Relay
    participant C as Communications (/internal/events)
    participant DB as eshragh_communications
    participant W as NotificationOutboxHostedService
    participant P as SMS / Bale / In-App

    S->>R: ثبت event در outbox_messages
    R->>C: POST /internal/events + X-Internal-Event-Key
    C->>DB: بررسی inbox_messages (idempotency)
    C->>C: رندر الگو از message_templates
    C->>DB: درج notification_outbox (status=queued, deduplication_key UNIQUE)
    W->>DB: خواندن رکوردهای سررسیدشده
    W->>P: ارسال به کانال هدف
    W->>DB: status=sent, provider_message_id, sent_at_utc
```

## نمودار ۷: خطای ارسال، Retry با Backoff و Dead-Letter

```mermaid
sequenceDiagram
    participant W as NotificationOutboxHostedService
    participant DB as notification_outbox
    participant P as Provider (TSMS / Bale)
    participant A as ادمین

    W->>DB: status=sending
    W->>P: ارسال پیام
    P-->>W: خطای شبکه / HTTP 5xx
    W->>DB: attempt_count + 1
    alt attempt_count < max_retries
        W->>DB: status=failed, next_attempt_at_utc = now + backoff
    else attempt_count >= max_retries
        W->>DB: status=dead_letter, failure_code
        A->>DB: POST /api/v1/communications/outbox/{id}/retry (بازنشانی به queued)
    end
```
