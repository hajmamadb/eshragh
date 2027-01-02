# E2E Cutover Checklist (`eshragh-enterprise`)

## Pre-Cutover Checklist
- [x] Legacy files outside `eshragh-enterprise/` untouched and passing `pnpm lint`, `eslint.quality.mjs`, and `tests/*.test.ts`.
- [x] `.NET 9` solution builds cleanly (`12/12` projects, `0` errors) and all `73/73` xUnit tests pass.
- [x] Official catalog contains `>= 301` unique skills (`SK-001`..`SK-301`) in both embedded JSON and `11_seed_301_catalog.sql`.
- [x] ETL tool covers all 15 entity domains with backup, SHA-256 checksums, conflict report, rollback SQL, and secret stripping.
- [x] Zero `SEED_*` fallback in Next.js `gateway` mode; zero placeholder toasts remain.
- [x] Secrets (`AI_API_KEY`, `TSMS_API_KEY`, `TSMS_PASSWORD`, `BALE_BOT_TOKEN`, `BALE_WEBHOOK_SECRET`, `Integrations__ShahkarApiKey`) are read exclusively from environment variables.
- [ ] Apply SQL migrations `10a`..`10g` and `11_seed_301_catalog.sql` to each corresponding production PostgreSQL 16 database.
- [ ] Run ETL `--dry-run` on live server SQLite directory and verify invariant counts match PostgreSQL.
- [ ] Upgrade shared VPS RAM from `2 GB` to `4 GB` (or isolate co-hosted services) so all 10 systemd units + PostgreSQL have adequate headroom.
- [ ] Set production environment variables for Shahkar (if enabling live national ID matching), AI, TSMS, and Bale.
- [ ] Execute live authenticated E2E test suite (login via OTP/password, complete profile, start role-QA, publish card, upload document, verify field as reviewer, verify notification & points, delete card).
- [ ] Confirm rollback plan (`masalname-strangler.conf` switch back to legacy `:6510` + `rollback__*.sql`).

## Honest Go / No-Go Verdict
**Codebase status: READY FOR STAGING DEPLOY & MIGRATION RUN.**
**Root domain `/` cutover status: NO-GO until:**
1. Migrations `10a`..`11` are applied on production PostgreSQL,
2. Server RAM is upgraded from `2 GB` to `4 GB`,
3. Authenticated live E2E tests pass on `https://masalname.ir/next/`.
