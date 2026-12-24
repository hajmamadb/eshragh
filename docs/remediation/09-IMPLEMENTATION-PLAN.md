# Implementation Plan

**Snapshot date:** 2026-12-24  
**Approach:** Order work by risk and dependency. Estimates are rough engineering effort in person-days, exclude provider/product/legal wait time, and must be revised after discovery. No Production application change, migration, commit, push, or deployment is included; the separately requested feedback status/note updates are recorded in the tracker.

## Sequenced backlog

| Work ID | Scope / related reports | Priority | Dependencies | Risk | Effort (person-days) | Proposed owner | Acceptance |
|---|---|---|---|---|---:|---|---|
| `SEC-01` | Verify/fix explicit role authorization for feedback list/detail/update/delete and database overview APIs. Separate finding, not one of the 31. | P0 | Confirm expected admin roles; inspect deployed policy via authorized process | High | 2–4 | Backend + Security | Route tests prove anonymous/non-admin denial and admin access; no user data in errors/logs; API contract documented. |
| `AUTH-01` | Correct password-configured state from valid credential material; address failing test. | P0 | Confirm hash/verifier source of truth | Medium | 1–2 | Auth engineer | Targeted auth test passes plus valid/missing/invalid credential cases; server verifier remains authoritative. |
| `OTP-01` | Trace user request through provider result, expiry, verify, and session creation. | P0 | SMS provider trace, controlled account, no Production write without approval | High | 2–4 diagnosis; fix estimate after evidence | Auth + SMS owner | Correlated sanitized trace; all valid/expired/reused/rate-limited cases pass; user sees correct final status. |
| `PROFILE-01` | Reproduce and correct username/profile-image persistence and save-state UX. | P0 | Controlled accounts; establish authoritative account store | Medium | 2–4 | Frontend + Backend | Saved username/avatar survive reload and fresh session; sync failure is visible/retryable; uniqueness/invalid payload tests pass. |
| `ACT-TEXT-01` | Resolve inline text submission versus text-document attachment for `BUG-20261224-002-CC8D`. | P1 | Product specifies full-text entry, file attachment, or both; map persistence/reviewer path | Medium | 2–4 after requirements | Activity owner + Product + Frontend | Text can be submitted through the approved path, persists after reload, and is visible to the authorized reviewer; validation/error states are clear. |
| `EXP-ROLE-01` | Define creator eligibility, distributor audience count, and verified-environment display for `BUG-20261224-001-7BED`. | P1 | Product defines role criteria and authoritative counter sources | Medium/high | 2–4 after requirements | Product + Data + Explore frontend | Role label and counters follow signed rules and match source data; verified environment state is unambiguous. |
| `DB-UX-01` | Correct unified-database dashboard source, loading/error states, and no misleading fallback count. | P1 | API contract and owner-defined database-count meaning | Medium | 1–3 | Frontend + Backend | UI count matches documented API result; on failure UI shows an explicit error and no fabricated metric. |
| `ACT-01` | Verify archive/restore and prior-activity separation for `BUG-20261212-005-7C71`. | P1 | Deployed source mapping; define which operations mark a record processed | High | 2–4 | Activity owner + Backend | Archive preserves history/evaluation; restore is permission-checked; normal UI has no irreversible delete of processed activity. |
| `EVID-01` | Evidence-to-claim workflow for 12-003 and SUG 12-001. | P1 | Evidence types, claim model, reviewer roles, privacy/retention policy | High | 5–9 after requirements | Product + Backend + UX | Evidence attaches to specific claim; reviewer sees related activity/evidence; changes and decisions are auditable; role matrix passes. |
| `EVAL-01` | Validate score formula, thresholds, missing-value handling, and conversion to hours/days. | P1 | Signed policy and expected numeric examples | High | 3–6 after policy approval | Evaluation owner + QA | Tests cover minimum/maximum/zero/missing/invalid/decimals and all boundaries; historical result semantics preserved. |
| `AUTH-UX-01` | Integrated auth flow/content package for 004–009, 011, 013. | P1 | Approved copy, consent/legal decision, official brand assets | Medium | 4–7 after decisions | UX + Frontend | New/returning, alternate method, failure, back/cancel, mobile/desktop flows tested; accessible focus/error/consent behavior. |
| `ID-POL-01` | Identity distinctions, field removal, Shahkar fallback: 001, 010, 012. | P1 | Product/Legal/process owner decision | High | 2–4 discovery; implementation TBD | Product + Legal + Identity | Signed policy, compatibility plan, explicit non-collection or minimized collection rules; no unapproved identity document field. |
| `CRED-01` | Multiple education credentials; BUG-20261215-001-A9EF. | P1 | Credential taxonomy, file/security/retention policies, existing-data analysis | High | 4–8 after schema design | Product + Data + Backend | Multiple typed credentials supported; existing data preserved; upload/review/access tests pass; migration plan reviewed before any migration. |
| `DASH-01` | Simple progress/badges request; BUG-20261212-004-3457. | P2 | Product definition of badges/progress source | Low/medium | 2–4 | UX + Frontend | Progress is understandable; details remain accessible; no duplicated navigation or regression. |
| `EXT-01` | Address, center codes, financial account, external gateways. | P2 | Product value, integration/Legal/security feasibility | High | 3–6 discovery per integration; build TBD | Product + Integration | Ownership, data purpose, cost, provider contract, risk and operating process approved before implementation. |

## Release gates

1. **Audit/containment:** Verify API authorization and clarify database metric semantics; do not claim secured until route-level tests and authorized deployment verification exist.
2. **Reliability:** Retain the confirmed local password-state fix; reproduce username persistence; collect OTP provider evidence before coding an assumed cause.
3. **Data integrity:** Validate activity archive and evidence linking with non-production data; schema changes require a separate migration/rollback proposal and approval.
4. **Product decisions:** Auth copy, identity policy, mandatory consent, identity-document fallback, finance and external gateways remain blocked until an owner signs requirements.
5. **Independent QA:** Developer does not independently mark their own report verified. Every closure includes build, environment, repro steps, expected/actual, test evidence, and independent verifier.

## Test plan per work package

- **Unit:** credential state, OTP expiry/reuse/rate-limit policy, profile validation/sync state, score formulas.
- **Integration:** authorization middleware + feedback APIs; storage queue + account-state endpoint + DB; SMS provider adapter with deterministic test double; claim/evidence persistence.
- **End-to-end:** signup/login, recovery from OTP failure, profile save across reload, archive/restore, reviewer evidence workflow, admin dashboard error state.
- **Regression/security:** role matrix, cross-account isolation, no sensitive OTP/identity data in logs, upload validation, no destructive history operations, no UI success when API persistence failed.

## Explicitly not authorized

This plan does not authorize Production access beyond read-only UI inspection, real OTP sends, database migrations, destructive data edits, provider account changes, policy/legal decisions, or deployment.

## Current work-item state

| Work ID | State at 2026-12-24 |
|---|---|
| `SEC-01` | Not started; role matrix and deployed authorization evidence required. |
| `AUTH-01` | Local source fix made; focused auth test, four-file regression batch (8 tests), and TypeScript check passed. |
| `OTP-01` | Blocked on provider trace and controlled test account. |
| `PROFILE-01` | Reproduction pending; code-level async-sync risk documented. |
| `ACT-TEXT-01` | Under review; current local flow distinguishes activity description from optional text-document attachments; Product decision pending. |
| `EXP-ROLE-01` | Under review; current local counts are visible, but role-qualification rules/authoritative metric are pending. |
| `DB-UX-01` | Not started; database-count meaning needs an owner. |
| `ACT-01` | Production verification pending. |
| `EVID-01` | Requirements and reviewer-role decisions pending. |
| `EVAL-01` | Blocked on authoritative policy and numeric examples. |
| `AUTH-UX-01` | Blocked on approved content/consent decisions. |
| `ID-POL-01` | Blocked on Product/Legal decisions. |
| `CRED-01` | Requirements and migration-impact analysis pending. |
| `DASH-01` | Product scope pending. |
| `EXT-01` | Deferred until discovery and feasibility owners are assigned. |
