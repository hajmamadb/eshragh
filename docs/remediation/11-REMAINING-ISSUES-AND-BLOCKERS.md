# Remaining Issues and Blockers

**Snapshot date:** 2026-12-24

## Evidence blockers

1. **Production source mapping:** Production reports version `mb_000.12.67`, build ID `my1dsay8`; no commit or build-artifact mapping to the local workspace is available. Local source presence is not proof of deployed behavior.
2. **OTP delivery:** The report and UI message do not establish provider acceptance or handset delivery. A provider trace/correlation ID and controlled test account are required. No live OTP was requested.
3. **Profile persistence:** Username/avatar failure has not been reproduced with a controlled account through local write, API response, durable DB state, and fresh-session read.
4. **Evidence report:** `BUG-20261212-003-8C0B` was moved from “resolved” back to “under review” because its prior note is not independent test evidence. Deployed reviewer flow remains to be verified.
5. **Activity deletion:** Local code has archive/restore behavior; deployed behavior and downstream-operation protection remain unknown.
6. **Attachments:** Report screenshots were not opened during this audit; the exact target in `BUG-20261223-004-658B` cannot be established from its text alone.
7. **New activity-text report:** `BUG-20261224-002-CC8D` is under review. Local code has a description textarea and optional text-document attachments, but whether that meets the requested full-text submission flow remains unverified.
8. **New Explore-role report:** `BUG-20261224-001-7BED` is under review. Local Explore shows several counters and discovered products; creator eligibility and distributor audience criteria need Product definition.

## Product, legal, and process blockers

- Whether Iranian/non-Iranian identity paths should be unified and what happens to existing accounts.
- Whether identity-type fields are redundant and whether mandatory identity-document collection is necessary/legal.
- Approved terms/pledge wording, placement, and required consent record.
- Shahkar fallback conditions, ownership, appeals, and sensitive-data retention.
- Authoritative evaluation formula, role-specific rules, rounding, and time-conversion examples.
- Claim/evidence lifecycle, acceptable document types, retention, reviewer roles, and audit history.
- Optional address purpose and retention; authoritative center-code source.
- Financial integration feasibility, provider, contract, consent, reconciliation, and operational support.
- Government/service-center gateway APIs and support/fallback ownership.
- Official and licensed logo/wordmark assets.
- Definition of inline text submission versus text-document attachment.
- Eligibility rules and authoritative counts for creator/distributor role presentation in Explore.

## Technical follow-up blockers

- Feedback/API route authorization needs a defined admin role matrix and tests.
- Database overview needs an authoritative definition of what “database count” measures and an explicit error state.
- Username/profile save needs an agreed source of truth and user-visible async sync states.
- Any evidence/credential schema change needs a migration plan, data-compatibility review, backup/rollback strategy, and approval before any migration.
- Evaluation code currently contains distinct threshold schemes; ownership must be mapped before consolidation.
- The confirmed auth-state issue has a narrow local-source fix; the focused test, eight-test regression batch, and TypeScript check pass. Production behavior remains unverified.

## Deferred / not performed

- No screenshots or attachments were opened.
- No Production DB rows were queried directly; no user credentials, OTP values, or provider secrets were inspected.
- No live OTP or external identity, bank, or government integration was invoked.
- At the user's request, status and management-note fields for all 31 feedback reports were updated through the admin UI; no report was deleted. No user-account or activity data, schema, or application code in Production was changed. No build, migration, commit, push, or deployment was performed. A narrow local-source change was made after the read-only audit phase to address the confirmed password-state test failure.

## Working-tree note

`APP_VERSION` was already modified from `mb_000.12.66` to `mb_000.12.67` during the audit. It was not changed or reverted by the audit. No build was run.
