# QA Test Plan

**Status:** Test strategy and current evidence snapshot. Production end-to-end verification is pending.

## Test levels

### Unit

- Password setup-state truth table: no stored credential, legacy default value, valid stored credential; login success/failure through the existing verifier.
- OTP expiry, one-time use, throttling, duplicate requests, and malformed input through deterministic service tests.
- Profile input validation, username normalization/uniqueness, state-sync queue transitions.
- Evaluation formulas only after an owner-approved rule sheet and expected vectors exist.
- Archive/restore transition rules and evidence status changes.

### Integration

- Feedback/database admin route authorization for anonymous, non-admin, and admin roles.
- Profile local write → sync API → durable store → fresh read; inject timeout and DB failure.
- OTP provider adapter: accepted, rejected, timeout, skipped, and retry cases. Use a provider stub; never send a live code during automated tests.
- Claim/evidence persistence, reviewer access, replacement/supersession, and audit history.
- Database overview API result and explicit failure response.

### End-to-end

- New account, existing account, incomplete account, and return after OTP failure.
- Username/avatar change, reload, and second-session display.
- Inline text submission or text-document attachment, according to the Product-approved path; confirm submitted work is visible to the authorized reviewer.
- Creator/distributor profile display, role eligibility, audience count, and verified-environment state against approved source data.
- Activity creation, archive, restore, and downstream evaluation preservation.
- Reviewer opens a verification item and sees only linked activity/evidence.
- Admin dashboard loading, empty, stale, and API-error states.
- Mobile and desktop auth content, keyboard navigation, focus, and screen-reader output.

### Security/regression

- Role/access matrix and cross-account isolation; avoid testing Production access without explicit authorization.
- Ensure OTP, password, identity number, and direct document URLs are absent from ordinary logs/errors.
- Verify upload type/size validation and access controls before any evidence upload feature is introduced.
- Ensure ordinary user/admin operations cannot irreversibly delete processed history.
- Verify failed persistence does not show success and retries are idempotent.
- Run existing state/router/database/evaluation regression suites after each related change.

## Results already observed

| Command/check | Result |
|---|---|
| `pnpm exec tsx --test tests/auth-password-setup.verify.ts` | Passed after local password-state fix |
| `pnpm exec tsx --test tests/auth-password-setup.verify.ts tests/evaluation-engines.verify.ts server/state/router.test.ts server/database/core.test.ts` | 8/8 tests passed |
| `pnpm run lint` | TypeScript check passed |
| Production OTP, identity, profile, activity, evidence flows | Not exercised |
| Build, migration, deployment | Not run |

## Defect closure evidence template

For each report record: original report ID, build/version and source mapping, environment, test account class (no PII), reproduction steps, expected result, actual result, evidence reference, developer, independent verifier, verification timestamp, and final disposition. A code change or status note alone does not close a report.
