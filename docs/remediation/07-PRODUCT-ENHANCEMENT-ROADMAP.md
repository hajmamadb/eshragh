# Product Enhancement Roadmap

**Status:** Discovery backlog; no new external integration or sensitive-data collection is approved.

| Feature | Value / users | Dependencies and risks | Cost/maintenance | Recommendation |
|---|---|---|---|---|
| Address collected later (`SUG-20261215-003-FD34`) | Can support specific later processes and geographic outreach. | Define purpose, optionality, consent, access, retention, and whether a partial address suffices. Avoid collecting at signup without need. | Discovery 1–2 person-days; implementation 2–3 after approved data policy. Ongoing retention/support cost. | P2; add only at a justified step and keep optional unless policy owner approves otherwise. |
| Center codes (`SUG-20261215-001-306A`) | Helps identify relevant seminary centers. | Requires canonical source, steward, change cadence, retired-code handling, manual override and audit. | Discovery 1–2 days; basic validated reference UI/API 2–4 once source exists. Maintenance follows source changes. | P2; first establish authoritative data owner and list. |
| Fund/IBAN account integration (`SUG-20261215-002-0408`) | Could reduce manual account entry and speed payment support. | Financial regulation, provider contract, consent, identity match, reconciliation, failure/support operations, fraud and data protection. | Feasibility 3–6 days; build estimate unavailable before provider/API/security discovery; ongoing reconciliation/support is material. | P2 discovery only; do not begin implementation without legal, finance, and security approval. |
| Government/service-center registration gateways (`SUG-20261223-001-EB60`) | Could reduce registration friction for users already authenticated elsewhere. | Provider API access, contract, identity mapping, availability, consent, fallback, account linking, and support ownership. | 3–6 discovery days per integration; implementation/maintenance cannot be estimated without provider documentation. | P2 discovery; preserve current signup path as fallback. |
| Multiple education credentials (`BUG-20261215-001-A9EF`) | Better represents users with multiple qualifications. | Typed model, sensitive-document handling, reviewer access, migration compatibility, retention. | 4–8 engineering days after taxonomy/schema/security decisions; additional storage and support cost. | P1 discovery/design because it affects verification data; do not migrate until rollback plan is approved. |
| Dashboard progress/badges (`BUG-20261212-004-3457`) | Makes progress and earned recognition easier to understand. | Define authoritative progress and badge rules; avoid redundant navigation and misleading gamification. | 2–4 engineering days after product definition; ongoing rule maintenance. | P2; validate comprehension with users before expanding. |
| Submit written works (`BUG-20261224-002-CC8D`) | Lets a creator submit a text work as evidence/output. | Decide inline editor versus text-file attachment or both; define limits, persistence, reviewer visibility, and sensitive-content handling. | 2–4 engineering days after requirements; ongoing storage and moderation cost depends on the chosen path. | P1 review; current local form has activity description and optional document attachment, not confirmed as the requested full-text flow. |
| Role-specific Explore metrics (`BUG-20261224-001-7BED`) | Helps distinguish creator output, distributor reach, and verified environments. | Define eligibility rules and authoritative data sources; avoid classifying a user by an arbitrary threshold. | 2–4 engineering days after policy and data contract; ongoing metric consistency cost. | P1 review; no role-classification policy change until approved. |

## Prioritization principles

1. Resolve data integrity, access control, and authentication reliability before adding integrations.
2. Prioritize changes that reduce friction without increasing sensitive-data collection.
3. Require a named owner for every external provider and reference dataset.
4. Include lifecycle cost, failure support, retention, and accessibility in the product decision.
5. Re-estimate work after requirements and external dependencies are known.
