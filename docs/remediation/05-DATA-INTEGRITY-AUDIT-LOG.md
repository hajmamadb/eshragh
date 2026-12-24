# Data Integrity and Audit Log

**Status:** Design recommendations; no operational records or schema changed.

## Three distinct concepts

1. **User-visible history:** Human-readable activity and status history relevant to the user's work.
2. **Archive:** A reversible way to remove an item from the active workspace without erasing its relationships or evaluation.
3. **Audit log:** Restricted, append-only evidence of who changed what, when, and why.

Do not treat an archive as an audit log or as deletion. These distinctions address `BUG-20261212-005-7C71` and support evidence-review traceability in `BUG-20261212-003-8C0B`.

## Observed state

Local activity UI contains archive/restore behavior and indicates that evaluation history remains recoverable. Production behavior and the protection of records already used in downstream operations are unverified. The current multi-store architecture means audit history must be designed around a clear authoritative persistence path.

## Recommended controls

- Normal user/admin UI must not physically delete processed activity or reviewed evidence.
- Archive/restore is explicit, reversible, permission-checked, and does not change score/decision history.
- Sensitive state transitions append an audit event containing actor ID, role, action, entity ID, timestamp, reason, and correlation ID.
- For high-value changes, record prior/new state as redacted structured fields; never log secrets or complete sensitive documents.
- Status changes should be append-only events or versioned records, not silent overwrite.
- Restrict audit-log reads by role; log access to sensitive evidence.
- A physical deletion process, if legally required, is separate, approved, retention-aware, and audited.
- Use transaction boundaries or a durable outbox where one user action updates multiple stores; retries must be idempotent.
- Report synchronization failure explicitly; do not show a durable-save success until the authoritative store confirms persistence.

## Acceptance tests

- Archive an activity with a completed evaluation; assert the record, evaluation, and evidence links remain intact.
- Restore the archived item and assert original IDs/history are preserved.
- Attempt normal UI deletion of processed activity; assert it is unavailable or safely rejected.
- Confirm each sensitive change records actor/action/time/reason without PII leakage.
- Verify unauthorized roles cannot read audit details or mutate history.
- Simulate DB/network failure and retry; assert no duplicate records and no success-shaped confirmation.
- Verify any approved retention deletion flow separately, with explicit authorization and audit evidence.

## Implementation gate

Do not add tables or migrate data until the canonical store, retention rules, role matrix, migration compatibility, backup, rollback, and reconciliation process are approved. Preserve all existing records during the design and test phase.
