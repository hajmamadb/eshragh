# Claim-Evidence Architecture

**Status:** Logical design proposal only. No schema or migration is authorized or created.

## Objective and related reports

Support a reviewer in determining whether a specific user claim is supported by relevant activity and evidence. Preserve the separate needs in `BUG-20261212-003-8C0B` (reviewer navigation) and `SUG-20261212-001-80B5` (user attaches evidence to a claimed role/skill).

## Proposed logical model

| Entity | Purpose | Important properties |
|---|---|---|
| `Claim` | One assertion about a role, skill, credential, or qualification. | Stable ID, subject, claim type, source activity, status, created/updated timestamps. |
| `EvidenceItem` | A file or reference attached to a specific claim. | Stable ID, claim ID, evidence type/source, safe storage reference, submitted date, status, superseded-by link. |
| `EvidenceReview` | One reviewer decision for one evidence item or claim. | Reviewer ID, decision, reason code/text, timestamp, policy/rule version. |
| `ClaimDecision` | Overall decision for the claim, distinct from individual evidence decisions. | Status, reviewer, timestamp, reason, linked review IDs. |
| `AuditEvent` | Append-only record of sensitive transitions and replacements. | Actor, action, entity IDs, timestamp, reason, correlation ID, redacted before/after values. |

These are conceptual entities, not assumptions about the current database or final table names. Keep file bytes in the approved file-storage path; persist only a protected storage reference and metadata in the relational model.

## Relationships and lifecycle

- A claim may have zero or more evidence items.
- Evidence must refer to exactly one claim; avoid an unscoped “documents” bucket.
- A review refers to an evidence item or a claim decision and identifies the reviewer and policy version.
- Replacing a document marks the earlier item superseded; it does not erase the prior review.
- Rejecting one evidence item does not automatically reject the entire claim unless the approved process says so.
- Claim status and evidence status remain distinct.
- Every change affecting a decision emits an audit event; ordinary user flows never physically delete reviewed evidence.

Suggested states (owner approval required):

- Claim: `draft`, `submitted`, `in_review`, `accepted`, `rejected`, `needs_more_evidence`, `withdrawn`.
- Evidence: `uploaded`, `in_review`, `accepted`, `rejected`, `superseded`, `withdrawn`.

## Authorization and privacy

- Users may submit and view only their own claims/evidence, subject to the product's approved visibility rules.
- Reviewers see only records assigned/authorized to them.
- Admin actions require an explicit role and are auditable.
- Do not put document contents, OTPs, identity numbers, or direct file URLs in ordinary logs.
- Define file type/size checks, malware scanning, encryption, retention, access expiration, and deletion policy before implementation.

## Required scenarios and tests

1. One claim, one valid evidence item; correct reviewer sees it.
2. One claim, multiple evidence items; each can be reviewed independently.
3. Invalid/incomplete evidence receives a visible reason and can be replaced without losing history.
4. Duplicate evidence is detected or explicitly allowed by the owner-defined rule.
5. Replacing evidence preserves prior item and review history.
6. Accepted/rejected evidence produces the correct claim-level state.
7. Unauthorized user/reviewer cannot read or alter another user's evidence.
8. Reviewer opens a verification row and sees only the linked claim, activity, evidence, and decision trail.

## Migration and rollback gate

Before any schema change, inventory current claim/activity/document fields and existing records. Provide a reversible migration plan, compatibility period, backup/restore test, access-control review, and data reconciliation report. No production migration is part of this proposal.
