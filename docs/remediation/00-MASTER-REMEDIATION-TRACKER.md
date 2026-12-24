# Master Remediation Tracker

**Audit snapshot:** 2026-12-24  
**Source of issue records:** Production feedback admin UI  
**Privacy:** Reporter names, phone numbers, and other identifiers are intentionally omitted. User descriptions are summarized where necessary.  
**Important:** “Confirmed” below means that the report exists and its text was reviewed. It does not mean the reported behavior was reproduced in Production.

## Current status summary (after the 2026-12-24 admin update)

| Panel status | Count |
|---|---:|
| Under review | 25 |
| In progress | 4 |
| Rejected/archived | 2 |
| **Total** | **31** |

The first audit snapshot contained 29 reports (24 bug reports and 5 suggestions). Two additional bug reports (`BUG-20261224-001-7BED` and `BUG-20261224-002-CC8D`) appeared in the Production panel during the follow-up, bringing the current type count to 26 bugs and 5 suggestions. All 31 records now have an action note. The 22 initially new records and two new follow-up records were moved to “under review”; the previously “resolved” evidence report was reopened because it lacked independent Production verification; the four in-progress and two rejected/archived records retain those states. No report is currently marked resolved.

### Per-report current status

**Under review (25):** `BUG-20261224-002-CC8D`, `BUG-20261224-001-7BED`, `BUG-20261223-016-91E6`, `BUG-20261223-015-591D`, `BUG-20261223-014-4ABB`, `BUG-20261223-013-CED9`, `BUG-20261223-012-2880`, `BUG-20261223-011-C189`, `BUG-20261223-010-089A`, `SUG-20261223-001-EB60`, `BUG-20261223-009-F1CC`, `BUG-20261223-008-3588`, `BUG-20261223-007-EA3C`, `BUG-20261223-006-EEB9`, `BUG-20261223-005-1342`, `BUG-20261223-004-658B`, `BUG-20261223-003-F776`, `BUG-20261223-002-AC50`, `BUG-20261223-001-D8F1`, `BUG-20261215-002-48C2`, `SUG-20261215-003-FD34`, `SUG-20261215-002-0408`, `SUG-20261215-001-306A`, `BUG-20261215-001-A9EF`, `BUG-20261212-003-8C0B`.

**In progress (4):** `BUG-20261212-006-077A`, `BUG-20261212-005-7C71`, `SUG-20261212-001-80B5`, `BUG-20261212-004-3457`.

**Rejected/archived (2):** `BUG-20261212-002-E720`, `BUG-20261212-001-986C`.

## Issue register

| Original report ID | User-reported issue (anonymized) | Type / proposed priority | Evidence and current disposition | Acceptance / approval owner |
|---|---|---|---|---|
| `BUG-20261224-002-CC8D` | User wants a place to submit the text they write. | Technical/UX / P1 | Under review. Local activity flow has a role/activity description field and optional text-document attachments, but these do not establish an inline full-text submission flow; Production reproduction pending. | Product defines inline text versus attachment; submitted text survives save/reload and is visible in the expected activity/review flow; Activity owner + QA. |
| `BUG-20261224-001-7BED` | Explore should distinguish creators by submitted work and show distributor audience and verified-environment status. | Product/data / P1 | Under review. Local Explore cards show activity, verified-environment, and follower counts; a products tab discovers work from activity attachments/links. The requested role qualification rule is not established. | Product defines role eligibility and authoritative counters; Explore shows correct role-specific metrics and verification state; Product + Data + UX QA. |
| `BUG-20261223-016-91E6` | Profile image does not display correctly. | Technical / P1 | Report text confirmed; not reproduced. Current local profile and public-profile paths need end-to-end comparison. | Image remains correct after save, refresh, and profile/Explore navigation, with a safe fallback; Frontend + Backend QA. |
| `BUG-20261223-015-591D` | Remove the image-zoom control. | UX / P2 | Preference request, not a confirmed defect. | Product/design approval; preserve keyboard and touch accessibility for any agreed zoom behavior. |
| `BUG-20261223-014-4ABB` | New username appears not to save. | Technical / P0 | Report text confirmed; not reproduced. Local code writes scoped state and syncs asynchronously, so early success feedback is a concrete risk, not proof of the reported failure. | Username survives reload and a second session; uniqueness and storage/network errors are tested; Frontend + Backend QA. |
| `BUG-20261223-013-CED9` | Terms/pledge content is duplicated or shown in the wrong location. | UX / P1 | Product/content request; local auth flow already contains terms-related content. | Approved single source and location; no duplicate text; Product + Legal/content owner. |
| `BUG-20261223-012-2880` | If Shahkar matching fails, collect form details and a mandatory identity-document image. | Product / privacy / P1 | Unapproved fallback proposal; no failure path was exercised. | Process owner and Legal approve necessity, retention, access, and fallback; otherwise do not collect the document. |
| `BUG-20261223-011-C189` | Show a short introduction with expandable full text and require a pledge checkbox before continuing. | UX / policy / P1 | Proposal; requires approved text and consent policy. | Approved copy, keyboard-operable expansion, explicit consent state and tested continuation rules; Product + Legal. |
| `BUG-20261223-010-089A` | Remove the identity-type field. | Product / policy / P1 | Requirement is unclear; downstream identity use not established. | Product/process owner confirms field is redundant and migration/compatibility impact is clear before removal. |
| `SUG-20261223-001-EB60` | Add government and service-center sign-up gateways. | Product / integration / P2 | External integration proposal; no provider contract or API validation. | Named integration owner, documented API/security review, fallback, and cost approval; Product + Integration. |
| `BUG-20261223-009-F1CC` | Remove welcome explanation. | UX / P2 | Repeats 008 and 006; its report ID remains independent. | Approved auth content audit removes only redundant text; Product/design. |
| `BUG-20261223-008-3588` | Remove welcome explanation. | UX / P2 | Repeats 009 and 006; its report ID remains independent. | Same auth-content acceptance as 009; Product/design. |
| `BUG-20261223-007-EA3C` | Move alternative sign-up methods out of the primary form into a separate section. | UX / P1 | Layout request; current implementation has multiple auth methods. | Primary action remains visually dominant; alternatives remain discoverable and usable on mobile/desktop; UX QA. |
| `BUG-20261223-006-EEB9` | Remove the welcome heading and supporting text. | UX / P2 | Repeats 008/009; preserve independent tracking. | Approved copy hierarchy removes duplicated/unneeded text without hiding essential instructions; Product/design. |
| `BUG-20261223-005-1342` | Place Login and Sign-up choices as page-level tabs above the form. | UX / P1 | Structural design request, not a confirmed defect. | New/existing-user flows are clearly distinct, accessible, responsive, and preserve entered state where expected; UX QA. |
| `BUG-20261223-004-658B` | Remove marked text and the following text. | UX / P2 | Text/layout request; exact marked area was not inspected from attachment. | Confirm target copy with reporter/product owner before removing; no essential policy or error guidance is lost. |
| `BUG-20261223-003-F776` | Reduce a blue block that draws focus away from the Login button. | UX / P2 | Visual perception report; no usability test performed. | Agreed hierarchy and contrast pass responsive/accessibility checks; UX QA. |
| `BUG-20261223-002-AC50` | Replace the product logo and wordmark. | Brand / UX / P2 | Asset URLs were supplied in the report but not validated. | Brand owner verifies asset ownership, source, dimensions, and licensing; then verify crisp rendering and accessible name. |
| `BUG-20261223-001-D8F1` | Use the same mobile/username and password login flow for Iranian and non-Iranian users. | Product / identity policy / P1 | Policy request, not a UI-only defect. Current auth code distinguishes identity flows. | Product/Legal approves account identity, legacy-account, and recovery impacts before any change. |
| `BUG-20261215-002-48C2` | User could not receive the login code. | OTP / security / P0 | Critical report confirmed. UI text recorded “sent,” but that does not prove provider acceptance or handset delivery. No live OTP was requested. | Traceable provider result, valid/expired/reused-code tests, rate limits, correct user feedback, and successful controlled end-to-end test; Auth + SMS provider owner. |
| `SUG-20261215-003-FD34` | Collect address later in the journey rather than at initial sign-up. | Product / privacy / P2 | Optional-data proposal. | Purpose, optionality, retention, and consent approved; address is not required before the approved step; Product + Legal. |
| `SUG-20261215-002-0408` | Integrate fund account/IBAN and rapidly open accounts for users who lack one. | Product / finance / P2 | High-dependency financial proposal. | Legal, security, provider contract, consent, reconciliation, and operational ownership approved; otherwise defer. |
| `SUG-20261215-001-306A` | Allow manual or automatic entry of seminary-center codes. | Product / data / P2 | Reference-data request; authoritative source not identified. | Owner and canonical code list identified; validation and update process approved; Product + Data owner. |
| `BUG-20261215-001-A9EF` | Request documents based on education level and allow multiple credentials. | Product / data / P1 | Data-model proposal; current data migration impact not established. | Approved credential types and cardinality; existing records preserved; upload/visibility/access rules tested; Product + Data owner. |
| `BUG-20261212-006-077A` | Define evaluation criteria, 100-point bands, and a weighted conversion to hours/days. | Policy / calculations / P1 | In progress in panel. User-provided weights total 100. Local code contains distinct evaluation schemes; these must not be conflated. | Policy owner signs off on definitions, formula, rounding, missing values, boundaries, and examples; unit tests pass; Evaluation owner + QA. |
| `BUG-20261212-005-7C71` | Activity entry is long/confusing, shows old activities, and allows deletion even after operations. | Data integrity / UX / P1 | In progress. Local code has archive/restore behavior, but Production behavior is unverified. | Archive/restore preserves history and evaluation; irreversible deletion is unavailable in normal flow; user can distinguish new entry from history; Data owner + QA. |
| `SUG-20261212-001-80B5` | Attach one or more documents to each claimed role/skill. | Product / evidence / P1 | In progress. Overlaps with 12-003 but remains a separate report. | Each evidence item is attached to a specific claim, review result and history; Product/process owner approves evidence rules. |
| `BUG-20261212-004-3457` | Add a simple progress/badge block to the dashboard and remove redundant top-level buttons. | UX / product / P2 | In progress. Request is not a reproduced defect. | Users can see current progress and earned badges; existing details remain reachable; Product/design approval. |
| `BUG-20261212-003-8C0B` | Selecting a verification row should show related activity and evidence. | Evidence / workflow / P1 | Previously marked resolved; reopened to under review because the note only asked the user to test. No independent Production verification. Local source contains evidence/detail UI. | Reviewer can open the exact claim, activity, evidence, and decision history with role checks; independent QA on deployed build. |
| `BUG-20261212-002-E720` | Test report. | Test data / low | Rejected/archived as test noise. Preserve the record; do not delete it. | Excluded from active defect metrics without destructive deletion; admin workflow owner. |
| `BUG-20261212-001-986C` | A location field is in the wrong place and should appear at the latest position. | UX / low | Rejected/archived; description is ambiguous and no reproduction steps are available. | Reopen only with exact screen, expected location, and steps; Product/design. |

## Cross-cutting work items

| Work item | Related reports | Priority | State |
|---|---|---|---|
| OTP delivery trace and safe end-to-end verification | `BUG-20261215-002-48C2` | P0 | Blocked on provider trace and controlled test account |
| Username persistence and honest save-state feedback | `BUG-20261223-014-4ABB` | P0 | Not reproduced; code-level sync risk identified |
| Password-setup state source of truth | Separate confirmed local test issue | P0 | Local fix made; targeted regression and TypeScript checks pass |
| Activity archive/restore and history verification | `BUG-20261212-005-7C71` | P1 | Local behavior partially present; Production check pending |
| Auth page content and layout package | 004–009, 011, 013, 005 | P1 | Await approved content and design decisions |
| Auth identity and fallback policy | 001, 010, 012 | P1 | Blocked on Product/Legal |
| Claim-evidence workflow | `BUG-20261212-003-8C0B`, `SUG-20261212-001-80B5` | P1 | Local UI evidence exists; data/workflow acceptance pending |
| Evaluation rule ownership and versioned test vectors | `BUG-20261212-006-077A` | P1 | Blocked on authoritative policy |
| Inline text submission vs text attachment | `BUG-20261224-002-CC8D` | P1 | Under review; Product decision and Production-flow verification pending |
| Creator eligibility and Explore audience/environment metrics | `BUG-20261224-001-7BED` | P1 | Under review; role rules and metric source pending |
| Unified-database dashboard correctness/access control | Not one of the 31; separate audit finding | P0 security / P1 UX-data | Requires authorized-route review and error-state fix |

## Closure rule

Do not transition an item to “verified resolved” until the record contains the build/version, test environment, repro steps, expected and actual result, evidence, developer, and an independent verifier. A panel note or a local-source implementation is not Production verification.
