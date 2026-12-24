# Authentication UX Redesign

**Status:** Proposal for review; product/legal decisions remain open. No authentication flow was redesigned in code during this pass.

## Current flow observations

The local auth page includes sign-in/sign-up states, nationality/identity differences, password and OTP options, terms/pledge content, Shahkar matching, and alternative entry points. The report cluster indicates that the hierarchy and content are not clear to users. The existence of these controls in local source is not proof that the Production build matches it.

Reports covered: `BUG-20261223-001-D8F1`, `BUG-20261223-002-AC50`, `BUG-20261223-003-F776`, `BUG-20261223-004-658B`, `BUG-20261223-005-1342`, `BUG-20261223-006-EEB9`, `BUG-20261223-007-EA3C`, `BUG-20261223-008-3588`, `BUG-20261223-009-F1CC`, `BUG-20261223-010-089A`, `BUG-20261223-011-C189`, `BUG-20261223-013-CED9`, and `SUG-20261223-001-EB60`.

## Proposed information architecture

1. **Entry choice:** Clear “Sign in” and “Create account” navigation above the form. Keep the chosen path visibly selected and keyboard accessible.
2. **Primary method:** Show the recommended method for the current account/identity policy. Do not silently hide another supported method.
3. **Alternative methods:** Place OTP, provider-based methods, and external gateways in a distinct “Other ways” section, with a clear provider name and state.
4. **Terms and pledge:** Use one approved source of copy. Show a short preview with an accessible expand control if Product/Legal approves. Record consent only when the user explicitly accepts the approved text and version.
5. **Identity matching:** Explain the Shahkar step and expected failure/retry path without promising a match. Any manual fallback must be designed only after the process owner approves the data collected.
6. **Feedback:** Each step has loading, success, failure, retry, and back/cancel states. “Sent” must reflect server/provider evidence, not merely a submitted request.

## Required scenarios

- New account, returning account, incomplete profile, previously verified account.
- OTP delivered, delayed, rejected, expired, reused, throttled, or unavailable.
- Primary identity match succeeds/fails; alternate path is offered only when authorized.
- User goes back, cancels, switches sign-in/sign-up, or retries after an error.
- Keyboard/screen-reader, small-screen mobile, and desktop use.

## Decisions that must not be made by implementation

- Whether Iranian and non-Iranian sign-in paths can be unified.
- Whether identity-type fields are required.
- Exact terms/pledge wording and whether consent gates continuation.
- Whether an identity-document upload is necessary after Shahkar failure.
- Whether government/service-center gateways are supported.
- Official logo and wordmark sources.

## Acceptance criteria

- User can tell whether they are signing in or creating an account before entering data.
- Primary and alternative methods are visually distinct but discoverable and accessible.
- No duplicate or contradictory welcome/terms copy is presented.
- Errors identify the failed step, offer a safe retry/back path, and do not claim delivery without evidence.
- Consent text is versioned and recorded only after approved explicit user action.
- Mobile and desktop flows pass keyboard, focus, contrast, and screen-reader checks.
- Existing account types remain recoverable; no policy-driven field is removed without signed approval.

## Validation plan

Run component tests for tab/state transitions and consent gating, integration tests against deterministic auth/provider doubles, and end-to-end flows for new/existing accounts and OTP failures. Conduct short moderated usability tests with task completion, mis-selection, and recovery metrics before treating the redesign as successful.
