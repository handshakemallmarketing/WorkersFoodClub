# Application and Infrastructure Architecture (as observed 2026-12-29)

Approved platforms: Railway and Cloudflare. Vercel is retired.

**Repository.** `handshakemallmarketing/WorkersFoodClub`, `main` `cc03c66`.

**Cloudflare (production, untouched).**
- Worker `workersfoodclub` v42 → custom domains `workersfoodclub.com`, `www`. Bindings: D1 `workersfoodclub-signups`, send_email, R2 `workersfoodclub-items`, three rate limiters, a Turnstile secret.
- Worker `foodclub-survey` v5 with D1 `foodclub-survey` (created 2026-12-29).
- R2 `sasha-drtest-20261229`: purpose UV (looks like a recovery test).
- Out of scope on the account: `getakye-site`, `cornerstonespices-site`, `shrill-limit-db24`.

**Railway project `workersfoodclub`.**
- `test`: `web` (integration branch, commit `bcb8b4c`), `web-pr185` (certification target, `e90b4c4`), `Postgres`, `db-backup`, `backup-watch`, `d1-backup`, `d1-backup-watch`; bucket `db-backups`.
- `Live`: `live-postgres` (empty, 5 GB volume), `live-db-backup`, `live-backup-watch` (both parked to 29 Feb), bucket `live-db-backups` (empty). No web service.

**Data stores.** Railway PostgreSQL (test, live), club D1, survey D1, R2 items bucket, Railway backup buckets.

**Open.** A target diagram of live web + Postgres + schedulers is not drawn until D-01 and the identity register settle.
