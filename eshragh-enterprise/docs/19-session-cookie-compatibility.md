# سازگاری Session و Cookie (Legacy ↔ Enterprise)

| ویژگی | Legacy | Enterprise (`EshraghCookiePolicy`) |
| --- | --- | --- |
| نام کوکی | `eshragh_app_session` | `eshragh_app_session` |
| `HttpOnly` | `true` | `true` |
| `Secure` | `true` در production | `true` در production |
| `SameSite` | `Lax` | `Lax` |
| `Path` | `/api` (و sub-pathها) | `/` (سازگار با `/api/v1/*` و `/next/*`) |
| `TTL` | `7` روز | `7` روز |
| ذخیره در DB | فقط `SHA-256` hash | فقط `SHA-256` hash در `auth_sessions.token_hash` |
| تمدید (rotation) | ندارد | `POST /api/v1/identity/session/refresh` |
| لغو فوری | حذف/revoke | `POST /logout` و `POST /sessions/revoke-all` |
| Cross-service | داخل تک‌پروسه | `POST /internal/sessions/validate` با `X-Internal-Event-Key` |

## رفتار پشت Nginx و `/next`
- در حالت `production` مقدار `NEXT_PUBLIC_GATEWAY_URL` خالی (same-origin) است؛ بنابراین تمام درخواست‌های `/api/v1/*` همان کوکی `eshragh_app_session` با `Path=/` را بدون نیاز به تنظیم دامنه cross-origin ارسال می‌کنند.
- هدرهای جعل‌پذیر `X-Verified-Reviewer-Id`، `X-Actor-Type` و `X-Internal-Event-Key` در لبه API Gateway حذف می‌شوند.
- در `Production` استفاده از هدر تست امضاشده (`X-Test-Auth`) همیشه غیرفعال است.

## نمودار ۸: اعتبارسنجی نشست در تمام میکروسرویس‌ها

```mermaid
sequenceDiagram
    participant B as مرورگر (/next)
    participant G as YARP Gateway
    participant S as Downstream Service (Dossier / Comms / ...)
    participant I as Identity (/internal/sessions/validate)
    participant DB as eshragh_identity.auth_sessions

    B->>G: Request + Cookie: eshragh_app_session=<token>
    G->>G: حذف هدرهای جعلی (X-Verified-Reviewer-Id, X-Actor-Type)
    G->>S: Forward Request
    S->>I: POST /internal/sessions/validate + X-Internal-Event-Key
    I->>DB: جست‌وجو با SHA-256(token)
    alt نامعتبر / منقضی / revoked
        I-->>S: 404
        S-->>B: 401 AUTH_REQUIRED
    else معتبر
        I-->>S: 200 {userId, phone, fullName, role}
        S->>S: بررسی RBAC و مالکیت
        S-->>B: 200 Response
    end
```
