# Railway readiness (existing project `workersfoodclub`, environment `test`)

| Area | State on this branch |
|---|---|
| Build / start | Unchanged: `pnpm install --frozen-lockfile && pnpm build`, `pnpm start`. `worker-app` is now a pnpm workspace package so the lockfile carries its dependencies (`@aws-sdk/client-s3`, `pg`); `pnpm install --frozen-lockfile` passes. |
| Migrations / order | Canonical: `node scripts/migrate.mjs` (pre-deploy, checksummed, advisory-locked). Club schema: applied idempotently at boot under its own advisory lock, only when the club site is enabled. |
| Switch | `CLUB_SITE_ENABLED=true` (default off; code not even loaded when off). Needs `PUBLIC_ORIGIN` (exact https origin; checked against the Origin header), `DATABASE_URL` (same database, schema `club`). |
| Variables for a test run (none set yet) | `CLUB_SITE_ENABLED=true`, `PUBLIC_ORIGIN=https://web-test-85b0bc18.up.railway.app`, `MAIL_MODE=log`, `TURNSTILE_SITEKEY` / `TURNSTILE_SECRET` = Cloudflare's published test keys. No S3 variables (photos disabled in test) and no `CF_API_TOKEN` (no mail leaves). |
| Health / diagnostics | Existing `/api/build-info`, `/api/db-health`. Commit id: `RAILWAY_GIT_COMMIT_SHA` is already read by the production-enable capability. |
| Isolation (verified) | The test URL returns 401 "private test site" without the password; the gate runs before the mounted club routes (tested in `club-mount.test.mjs`). |
| Cookies / proxy / limits | Cookies are `Secure; HttpOnly; SameSite=Lax`. Client IP comes from `x-real-ip` set by the platform proxy; a client-sent `cf-connecting-ip` is discarded. Rate limits are in memory (signup 3/min, forgot 3/min, login 10/min per address): **run one instance**. |
| Email adapter | Cloudflare Email API (`CF_API_TOKEN`, `CF_ACCOUNT_ID`) or `MAIL_MODE=log`. Never enabled in test. |
| Background jobs | Club site has none. Canonical jobs are `vercel.json` crons (`/api/membership-renewal-cron` `0 6 * * *`, `/api/offer-intent-purge` `0 4 * * *`) which **do not run on Railway** unless scheduled there. Railway `test` has no service for them. Decide owner and schedule before cutover so there are neither zero nor two schedulers. |
| Backups (observed) | `test`: daily DB backup 03:00, watcher 15:20, D1 backup 03:30, watcher 15:40. `Live`: backup and watcher are parked on **29 February** schedules, so no daily protection exists there yet, and the D1 backup/watch pair exists only in `test`. A successful deploy is not protection. I did not change these (production jobs stay off during preparation). |
| Restore | `scripts/test-postgres-backup-restore.sh` (existing, runs in CI). Restore of a Railway backup is not rehearsed here. |
| Logs | Club code logs error codes and messages only; email addresses appear in log-mode mail output, so `MAIL_MODE=log` is for test only. |
| Rollback | Switch off `CLUB_SITE_ENABLED` and redeploy the previous commit; the club schema is additive and unused when off. See CUTOVER.md for the production path. |

## Vercel assumptions still in active paths (inventory, not changed)

`production-application-access-activation.yml` and `production-access-v2-recovery.yml` compare `VERCEL_GIT_COMMIT_SHA` with the governed SHA; `conformance.yml` waits for an exact-head Vercel deployment on four named PR branches; `vercel.json` carries rewrites (read by `server/index.mjs`) and crons. These are exact-release controls. They should be re-pointed at `RAILWAY_GIT_COMMIT_SHA` and Railway deployment status through the executive-approval path, with CI never authorizing its own production release. This branch adds a CI step but **no** deploy step and no automatic production authorization.

## One-line list to deploy this branch to `test` (needs approval)

1. Point the `test` web service at the integration branch. 2. Set the four variables above. 3. Deploy. 4. Pass the gate, sign up with a synthetic address, read the verification link from the log, exercise announcements/events/calendar. 5. Point it back.
