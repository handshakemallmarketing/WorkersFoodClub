# Railway Operational Readiness Register (2026-12-29)

| Service | Env | Role | Deployed commit (DO) | Scheduler owner | Notes |
|---|---|---|---|---|---|
| `web` | test | test web app | `bcb8b4c` (integration branch, 2026-12-27) | n/a | retire/replace after #185 and #186 |
| `web-pr185` | test | temporary certification service | `e90b4c4` (pinned redeploys, last 2026-12-29 16:18Z) | n/a | 11 commits behind #185 head (D-01); temporary |
| `Postgres` | test | database | image `postgres-ssl:18` | n/a | |
| `db-backup` / `backup-watch` | test | pg_dump 03:00Z / watchdog 15:20Z | `09b212a` | Railway cron | one owner each |
| `d1-backup` / `d1-backup-watch` | test | club D1 export 03:30Z / watchdog 15:40Z | `21f96ae` | Railway cron | uses the account-wide token (C-01) |
| `live-postgres` | Live | database | image `postgres-ssl:18` | n/a | empty |
| `live-db-backup` / `live-backup-watch` | Live | parked schedules (29 Feb) | source branch `railway-move` (repoint to `main`; files are identical) | Railway cron | un-park only when the database has tables; empty-DB handling in `run.sh` must be decided |
| Renewal scheduler, offer-intent purge scheduler | ? | named in the mandate | UV | UV | locate owner and commit; one scheduler per job |
| Future Live web | Live | none | n/a | n/a | not created |

To verify read-only next: job idempotency and concurrency safety, secret references, environment isolation, rollback steps, GitHub auto-deploy (previously not firing, deploys were by hand).
