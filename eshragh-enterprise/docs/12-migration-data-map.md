# Migration Data Map (`eshragh-enterprise` ETL)

Source tool: `eshragh-enterprise/tools/etl-sqlite-to-postgres/etl-runner.mjs` (TypeScript wrapper: `etl.ts`).

| # | Entity Domain | Legacy Source | Target PostgreSQL DB | Target Table | PK / Conflict Key | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `users` | `eshragh-core.sqlite.users_registry` | `eshragh_identity` | `users` | `user_id` | Deduplicated; secrets stripped from `profile_json` |
| 2 | `profiles` | `eshragh-core.sqlite.bale_chat_links` | `eshragh_identity` | `bale_chat_links` | `phone` | Preserves verified Bale links |
| 3 | `activity_cards` | `eshragh-core.sqlite.activities_registry` | `eshragh_activities` | `activity_cards` | `id` | Preserves activity JSON & owner phone |
| 4 | `role_skills` | `smart_skill_catalog` / `role_skill_entries` / `smart-skill-catalog-301.json` | `eshragh_dossiers` | `smart_skill_catalog` | `id` | **Asserts `>= 301` official records (`SK-001`..`SK-301`)** |
| 5 | `dossiers` | `eshragh-core.sqlite.smart_skill_cases` | `eshragh_dossiers` | `dossier_cases` | `id` | Preserves verification status |
| 6 | `evidence_documents` | `eshragh-core.sqlite.role_document_files` | `eshragh_dossiers` | `role_documents` | `id` | Binary files remain outside public web root |
| 7 | `evaluations` | `skill_evaluations_store`, `amin_records_ledger`, `renewal_submissions` | `eshragh_evaluations` | `evaluation_policies`, `amin_verified_history`, `renewal_submissions` | `policy_key` / `id` | Preserves `start_date_verified_by_human` strictly |
| 8 | `points` | `gamification_point_ledger` (core or split DB) | `eshragh_gamification` | `point_ledger` | `id` | Preserves idempotency key & amount |
| 9 | `badges` | `gamification_user_badges` + 6 config collections | `eshragh_gamification` | `gamification_user_badges`, `gamification_configs` | `grant_id` / `(collection_name,item_id)` | Full config parity |
| 10 | `notifications` | `system_announcements` | `eshragh_communications` | `announcements` | `id` | Persistent announcements |
| 11 | `direct_messages` | `direct_conversations` | `eshragh_communications` | `direct_threads` | `id` | Thread metadata |
| 12 | `groups` | `groups_registry` | `eshragh_activities` | `groups` | `id` | Preserves slug & owner |
| 13 | `feedback` | `feedback_reports` | `eshragh_communications` | `support_tickets` | `id` | Preserves tracking code |
| 14 | `policies` | `system_audit_log`, `smart_dossier_policy`, `hub_services` | `eshragh_admin_ops`, `eshragh_dossiers`, `eshragh_hub_services` | `audit_logs`, `dossier_policy_versions`, `hub_services` | `id` / `version` | Versioned snapshots |
| 15 | `integrations` | `ai_models`, `tsms_settings`, `bale_settings` | `eshragh_admin_ops` | `ai_model_configs`, `integration_configs` | `id` / `provider` | **ALL secret keys stripped (`api_key`, `password`, `token`, `secret`)** |

## CLI Usage
- Read-only audit: `node eshragh-enterprise/tools/etl-sqlite-to-postgres/etl-runner.mjs --dry-run --data-dir ./data`
- Export with backups & rollback SQL: `node eshragh-enterprise/tools/etl-sqlite-to-postgres/etl-runner.mjs --write --data-dir ./data --backup-dir ./backup --out-dir ./etl-out`

## Required Invariants
`manifest.json` reports exact counts and SHA-256 checksums for: `users`, `activityCards`, `roleSkills` (`>= 301`), `dossiers`, `points`, `notifications`, `tickets`, `documents`, plus `conflicts[]`, `backups[]`, and `rollbackFiles[]`.
