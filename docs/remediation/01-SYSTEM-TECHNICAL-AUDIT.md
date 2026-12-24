# System Technical Audit

**Snapshot date:** 2026-12-24  
**Scope:** Read-only audit of the application architecture, relevant source paths, existing technical-audit documents, local database schemas/counts, selected isolated tests, and the 29 feedback records in the Production admin UI.  
**Out of scope:** Production account/business-data reads or writes, live OTP requests, image attachments, destructive operations, deployment, migrations, and policy/legal decisions. Following the user's later request, only report status and management-note fields for feedback records were updated in the admin UI; no account or activity data was changed.

## Executive summary

The first Production-panel pass found 29 reports. Two newer reports appeared in the follow-up, bringing the current panel count to 31; their associated local flows were reviewed and documented below. This audit found three classes of risk:

1. **Immediate security/data exposure risk:** The local feedback API router has no visible authentication/role guard, while it exposes report-list/detail and mutation operations. The exact deployed network exposure was not tested. Treat it as P0 until route-level authorization is proven.
2. **High-impact reliability gaps:** OTP UI success is not evidence of SMS delivery; username/profile persistence is locally optimistic with asynchronous server synchronization; the feedback dashboard can present fallback database counts as if they were real; and errors are silently swallowed in related dashboard paths.
3. **Product and data decisions:** Authentication policy, identity-document collection, evidence requirements, evaluation formulas, financial integrations, and third-party gateways require named owners and approval. They must not be resolved by unilateral code changes.

The Production UI exposed 29 user reports (24 bug-type, 5 suggestions). Their text and statuses were reviewed and are preserved individually in the tracker. None of the user-reported Production issues was reproduced against a build whose source revision could be verified. One local automated auth test is reproducibly failing and is a confirmed code/test mismatch; see “Verification”.

## Evidence labels

- **Observed:** Directly seen in source, a local test result, a local schema/count, or the Production admin UI.
- **Confirmed test failure:** A test was executed and failed consistently.
- **Hypothesis:** Plausible explanation based on code flow, not a reproduced user-visible failure.
- **Unverified:** Requires deployed-build testing, an authorized provider trace, or an owner decision.

## Architecture and runtime

The existing audit records a React 19 + TypeScript frontend built with Vite 8 and Tailwind 4, an Express backend, Node's built-in SQLite support, and integrations including Firebase Auth/Firestore, TSMS, Bale, and Shahkar. State is distributed across browser storage, SQLite, and selected Firestore flows. This is not a single persistence path; any fix involving account/profile data must verify write, sync, read, and display behavior across the involved stores.

Relevant existing architecture and database analyses:

- [Architecture audit](../../technical-audit/01-architecture.md)
- [Database audit](../../technical-audit/03-database.md)
- [API and integration audit](../../technical-audit/04-api-and-integration.md)
- [Security audit](../../technical-audit/05-security.md)
- [Testing and QA audit](../../technical-audit/07-testing-and-quality-assurance.md)
- [Evidence and limitations](../../technical-audit/10-evidence-and-limitations.md)

## Findings

### A. Feedback admin and unified-database dashboard

- **Observed:** The Production admin UI lists 29 reports. The local SQLite database has a feedback table but zero local feedback records. Other inspected local SQLite databases do not contain the user feedback set. Therefore, the local data cannot establish Production data integrity or completeness.
- **Follow-up:** The admin UI later showed 31 reports, including two new activity/Explore reports. Their current local code contains an activity-description field plus optional text-document attachments, and Explore shows activity, verified-environment, follower counts and discovered products. This does not establish that the exact requested flows work in Production or that role eligibility rules are implemented.
- **Observed in local code / prior audit:** The feedback router contains report listing/detail and mutation endpoints without an apparent route-level authentication/role guard. The route is mounted from the server. Network reachability and deployed authorization were not tested.
- **Observed in local code / prior audit:** The database overview UI has a fallback database count of 4, while the current overview API returns 1 and counts tables in the central database. Errors can be ignored, allowing a fallback value to look authoritative.
- **Risk:** Unauthenticated or under-authorized access could expose or modify user feedback if the deployed route has the same behavior; fallback metrics can mislead administrators.
- **Action:** Verify centralized auth middleware and production route policy without probing unauthorized data. Add explicit loading/error states and derive counts from a documented source. Review audit trail for status changes and deletion.
- **Evidence:** [Feedback router](../../server/feedback/router.ts), [Feedback admin workspace](../../src/features/admin/FeedbackAdminWorkspace.tsx), [Security audit](../../technical-audit/05-security.md).

### B. OTP

- **Observed:** The frontend calls `requestOtp` and the `/api/auth/send-otp` path. The current flow records channel/provider outcomes in diagnostic logs and stores verification code state in memory.
- **Observed:** The selected report says the user did not receive a code. A UI message indicating “sent” does not prove provider acceptance or handset delivery.
- **Not performed:** No live OTP request, phone number use, provider action, or Production authentication attempt.
- **Hypotheses:** Provider rejection/timeout, UI/backend state mismatch, resend/rate-limit behavior, in-memory state loss, expiry/reuse handling, or a delivery issue. The available evidence does not distinguish them.
- **Action:** Use a controlled test account and a provider trace/correlation ID. Record sanitized provider status, latency, expiry, attempt count, and final verification outcome. Never log the OTP or full phone number.
- **Evidence:** [OTP/auth service](../../src/services/auth.service.ts), [SMS integration](../../server/sms/tsms.ts), [server routes](../../server.ts).

### C. Username/profile persistence

- **Observed:** The profile editor writes scoped social-profile state locally; the state-sync service queues asynchronous writes to `/api/state/account/:scopeKey` and retries. The UI can report success before remote persistence is confirmed.
- **Hypothesis:** A user can see a success state while the remote update is pending or ultimately fails, or may see different values across clients. This is a risk in the save contract, not proof that it caused the reported incident.
- **Action:** Trace one test account through local write, API response, database persistence, fresh-session read, and all profile/Explore projections. Define explicit “saved locally / syncing / synced / failed” semantics; preserve queued retries and surface terminal failures.
- **Evidence:** [My Page](../../src/features/my-page/MyPage.tsx), [State sync service](../../src/services/state-sync.service.ts), [Storage](../../src/lib/storage.ts).

### D. Activity history and evidence review

- **Observed:** Local activity UI includes archive/restore behavior and retains evaluation history. The local admin inspector includes activity/evidence detail views.
- **Unverified:** Whether the Production build has these paths, whether destructive actions are impossible after downstream operations, and whether reviewers can reliably open evidence from each claim.
- **Action:** Compare deployed build to source, then test archive/restore and reviewer evidence flow with non-production test data. Preserve existing rows and history.
- **Evidence:** [Activity registration](../../src/features/activity-registration/ActivityRegistrationPage.tsx), [Admin dashboard](../../src/features/admin/AdminDashboardPage.tsx), [Inspector panel](../../src/features/admin/AdminInspectorPanel.tsx).

### E. Evaluation rules

- **Observed:** One tested evaluation engine includes boundaries at 40/41, 60/61, and 80/81. Other evaluation code uses A >= 85, B >= 70, and C >= 50. These appear to be separate models, but the policy ownership and intended relation are not documented by the user reports.
- **Observed:** The report gives four weights (25, 15, 30, 30) summing to 100 and expects a weighted conversion to time. No authoritative conversion formula or expected examples were supplied.
- **Action:** Identify each evaluation model, caller, stored result, and policy owner. Do not merge models or change thresholds until the owner signs off. Version rules and preserve historical outcomes.
- **Evidence:** [Skill evaluation](../../src/lib/skill-evaluation.ts), [Evaluation admin workspace](../../src/features/admin/EvaluationAdminWorkspace.tsx), [Evaluation tests](../../tests/evaluation-engines.verify.ts).

### F. Authentication setup state (fixed locally; validation in progress)

- **Confirmed root cause:** `hasConfiguredPassword` treated `profile.passwordSet === true` as sufficient, even when no corresponding stored credential existed.
- **Impact:** Inconsistent account setup/login state. This is not evidence of an authentication bypass; server-side credential enforcement must be assessed separately.
- **Change:** Removed the profile-flag shortcut; the helper now derives configured state from the stored account credential.
- **Validation:** The existing regression test and `pnpm run lint` pass after the change. The adjacent isolated regression batch remains in progress.
- **Evidence:** [Auth service](../../src/services/auth.service.ts), [Password setup verification](../../tests/auth-password-setup.verify.ts).

## Database observations

- Local database inspection was read-only. The feedback table contained zero local rows; this says nothing about Production.
- The application has multiple SQLite files and separate persistence paths. The current architecture does not justify treating them as one unified transactional database.
- Existing database audit notes JSON-backed fields and sparse relational constraints. For future schema changes, first prepare a migration plan, backups/rollback procedure, compatibility analysis, and test fixture. No schema or operational data was changed in this audit.
- No assertion about Production duplicates, missing rows, or user-data corruption can be made from the available local snapshot.

## Verification performed

| Check | Result |
|---|---|
| `server/state/router.test.ts` | Passed |
| `server/database/core.test.ts` | Passed |
| `tests/evaluation-engines.verify.ts` | Passed |
| `tests/auth-password-setup.verify.ts` | Failed before the local fix; passed after it |
| `pnpm run lint` (`tsc --noEmit`) | Passed after the local fix |
| Production OTP / identity / profile / archive flows | Not exercised |
| Build/deploy | Not run |

The targeted auth regression, router/database/evaluation regression batch, and TypeScript check passed after the local fix. No build was run because it may alter version metadata and the working tree already contained a concurrent `APP_VERSION` change.

## Working-tree and source-to-production caveat

At audit time `APP_VERSION` was modified from `mb_000.12.66` to `mb_000.12.67`. The audit did not edit or revert it. The Production UI reported version `mb_000.12.67` and build ID `my1dsay8`; no source commit/build artifact mapping was established. Therefore, matching version strings do not prove that the local source is the deployed source.

## Immediate sequence

1. Verify route authorization and safe error states for feedback/database admin APIs.
2. Keep the confirmed password-setup fix; targeted tests and type-check now pass.
3. Reproduce username persistence and text-submission expectations locally using test accounts; make success feedback reflect actual persistence.
4. Obtain provider trace evidence before any OTP conclusion or Production closure.
5. Independently validate the evidence report and activity archive behavior on the deployed build.
6. Obtain Product/Legal decisions for identity, consent, evidence, role qualification, and integrations before changing those flows.

## Changes made

At the read-only audit snapshot, no application code or operational data had been changed. Afterward, the user explicitly requested status/action-note updates for feedback reports; those feedback metadata fields were updated through the admin UI. Separately, a narrow development-source fix was made for the confirmed password-state test failure. No application deployment, schema migration, user-account data change, activity-record change, or destructive operation occurred.
