# Application and Infrastructure Architecture (as observed 2026-12-29)

Approved platforms: Railway and Cloudflare. Vercel is retired.

**Repository.** `handshakemallmarketing/WorkersFoodClub`, `main` `3c261fe` (after the merges of #185 and #187).

**Cloudflare (production, untouched).**
- Worker `workersfoodclub` v42 → custom domains `workersfoodclub.com`, `www`. Bindings: D1 `workersfoodclub-signups`, send_email, R2 `workersfoodclub-items`, three rate limiters, a Turnstile secret.
- Worker `foodclub-survey` v5 with D1 `foodclub-survey` (created 2026-12-29).
- One further R2 test bucket exists; its purpose is not established (O-04).
- Other Workers on the account belong to other projects and are out of scope.

**Railway project `workersfoodclub`.**
- `test`: `web` (integration branch, commit `bcb8b4c`), `web-pr185` (certification target, pinned to an older #185 commit), `Postgres`, `db-backup`, `backup-watch`, `d1-backup`, `d1-backup-watch`.
- `Live`: `live-postgres` (empty, 5 GB volume), `live-db-backup`, `live-backup-watch` (both parked to 29 Feb). No web service.

**Data stores.** Railway PostgreSQL (test, live), club D1, survey D1, R2 items bucket, Railway backup buckets.

**Open.** A target diagram of live web + Postgres + schedulers is not drawn until D-01 and the identity register settle.

## Target architecture decision (owner direction 2026-12-30; not a deployment record)

The current desired topology is one enterprise, one public domain and one canonical Railway application. Retain Cloudflare DNS, edge security, public acquisition design, survey intake, approved R2 media and mounted legacy compatibility. Railway serves the integrated public homepage, /app member workspace, canonical enrollment and employee/scoped operational surfaces, with PostgreSQL as the single canonical enterprise authority (identity/households, catalog/offer, inventory, order, obligation, settlement, fulfillment and audit). Separate survey D1 intake and legacy D1 data are preserved until consent/provenance, identity crosswalk, mapping, restore and migration are certified. No competing membership, catalog writer, stock or financial authority. Preserve distinct roles and one owner per scheduled job. This is a target architecture, not proof that a Live web service exists or that the domain has moved. The earlier topology is dated; re-read authorized infrastructure metadata before release. See [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) for full source map, work packages and E1–E9 certification.
