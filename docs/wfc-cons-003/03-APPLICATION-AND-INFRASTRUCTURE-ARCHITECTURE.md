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
