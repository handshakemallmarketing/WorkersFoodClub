# Railway Operational Readiness Register (2026-12-29)

| Service | Env | Role | Deployed commit (DO) | Scheduler owner | Notes |
|---|---|---|---|---|---|
| `web` | test | test web app | `bcb8b4c` (integration branch, 2026-12-27) | n/a | retire/replace after #185 and #186 |
| `web-pr185` | test | temporary certification service | pinned to an older #185 commit (last redeploy 2026-12-29 16:18Z) | n/a | temporary; retire after #186 lands |
| `Postgres` | test | database | image `postgres-ssl:18` | n/a | |
| `db-backup` / `backup-watch` | test | pg_dump 03:00Z / watchdog 15:20Z | `09b212a` | Railway cron | one owner each |
| `d1-backup` / `d1-backup-watch` | test | club D1 export 03:30Z / watchdog 15:40Z | `21f96ae` | Railway cron | token handling: see 06 |
| `live-postgres` | Live | database | image `postgres-ssl:18` | n/a | empty |
| `live-db-backup` / `live-backup-watch` | Live | parked schedules (29 Feb), root directory `/backup`, Dockerfile build, no migration command | repository set, **trigger branch not readable through the available tools**; the only deployments came from `railway-move` | Railway cron | A git-triggered redeploy could at most run one extra backup (pg_dump, upload, prune with a minimum-keep floor); it cannot migrate or change data. Owner: set the trigger branch or disable auto-deploy in Railway settings |
| Renewal scheduler, offer-intent purge scheduler | ? | named in the mandate | UV | UV | locate owner and commit; one scheduler per job |
| Future Live web | Live | none | n/a | n/a | not created |

To verify read-only next: job idempotency and concurrency safety, secret references, environment isolation, rollback steps, GitHub auto-deploy (previously not firing, deploys were by hand).


## Merge safety for the Live project (read-only check, 2026-12-29)
- Live has no web service and no pre-deploy migration command, so merging to `main` cannot migrate a Live database.
- `live-postgres` is an image service, not a repository service, so a git push cannot redeploy it.
- The only repository-connected Live services are the two backup cron services (root directory `/backup`). Their worst case is one extra backup run. Merging does not authorize a production deployment, and no deployment was triggered or requested.
- The test environment services pin commits and carry the only migration command (`node scripts/migrate.mjs`); they use their own database.
