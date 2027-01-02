# Enterprise Feature Completeness Summary

## Completed (UI + API + DB + Gateway + RBAC + Automated Tests)
- **Official 301 Role-Skill Catalog**: All `301` records (`SK-001`..`SK-301`) embedded in `Eshragh.SmartDossier.Service` and exported in `database/migrations/11_seed_301_catalog.sql`. Full 12-endpoint `/api/v1/catalog/*` API wired to `/admin/skills`.
- **Smart Dossier Full Lifecycle**: All 28 official fields, 10 official statuses (including `conflicting` & `expired`), `document`, `revision`, `close-by-user`, `reopen`, `initial-verify`, `evaluate`, `final-decision` (human-only invariant strictly enforced), policy versions & rollback, audit logs, feedback, and persistent notifications.
- **Role-QA Guided Engine**: `/role-qa` wired to `/api/v1/role-qa/*` (start, validated option answer, 301-only recommendations, save, restart).
- **Groups & Collaboration**: `/group` and `/group/[groupName]` wired to `/api/v1/groups/*` with manager/admin RBAC, plus `/api/v1/activities/collaboration-requests`.
- **Direct Messages & Persistent Notifications**: `/direct` wired to `/api/v1/direct/*` with participant-only 403 isolation; `/notifications` wired to `/api/v1/notifications/*` and Outbox event fanout.
- **Secure Role Documents**: `/api/v1/role-documents/*` with MIME allowlist, magic-byte validation, filename sanitization, outside-public-root storage, HMAC signed expiring download URLs, and RBAC.
- **Evaluation & Amin 1405**: `/api/v1/evaluations/*` (policy/reset, distributor, peer review config, renewals, expiry reminders run, Amin summary/payment restricted strictly to human-verified records, role matrix, entity roles, queue status).
- **Gamification Engine**: `/api/v1/gamification/*` (14 config collections CRUD, pure dry-run rule simulation, badge explain, approvals, fraud alerts, audit logs).
- **AI Models, TSMS & Bale Admin**: `/api/v1/ai-models/*` and `/api/v1/integrations/*` wired in `CoreSettingsWorkspace.tsx`, reading secrets strictly from env vars with zero secret leakage.
- **Gateway Mode Integrity**: `eshragh-store.tsx` starts empty/unauthenticated in `gateway` mode (zero `SEED_*` leaks) and mutations call APIs first without fake success toasts.
- **Placeholder Removal**: Removed legacy placeholder buttons/toasts from `/my-page`, `/auth`, `/direct`, `/points`, `/admin/skills`, `/admin/gamification`, `/admin/evaluation`, and `CoreSettingsWorkspace`.

## Partial (Real Backend + UI, External Provider Pending)
- **`/profile-completion` Shahkar verification**: Checksum validation, hashing, rate limit, and real HTTP client hook implemented; live external Shahkar API requires `Integrations__ShahkarApiUrl` and `Integrations__ShahkarApiKey` on the server.
- **`/security-setup` WebAuthn Passkey**: Credential metadata registration/removal works in PostgreSQL; full server-side FIDO2 cryptographic assertion verification is recommended before replacing OTP/password entirely.

## Not Yet Run on Production Server
- Migrations `10a` through `11` have been generated and verified syntactically/in tests, NOT yet applied to the live PostgreSQL 16 databases on `mamad`.
- Live authenticated browser E2E walkthrough across all 39+ routes on the VPS (pending RAM upgrade 2 GB → 4 GB and user approval to deploy).
