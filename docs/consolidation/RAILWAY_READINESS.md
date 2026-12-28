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
| Background jobs | Club site has none. Canonical jobs are defined in `config/jobs.json` (formerly Vercel crons) (`/api/membership-renewal-cron` `0 6 * * *`, `/api/offer-intent-purge` `0 4 * * *`) which **do not run on Railway** unless scheduled there. Railway `test` has no service for them. Decide owner and schedule before cutover so there are neither zero nor two schedulers. |
| Backups (observed) | `test`: daily DB backup 03:00, watcher 15:20, D1 backup 03:30, watcher 15:40. `Live`: backup and watcher are parked on **29 February** schedules, so no daily protection exists there yet, and the D1 backup/watch pair exists only in `test`. A successful deploy is not protection. I did not change these (production jobs stay off during preparation). |
| Restore | `scripts/test-postgres-backup-restore.sh` (existing, runs in CI). Restore of a Railway backup is not rehearsed here. |
| Logs | Club code logs error codes and messages only; email addresses appear in log-mode mail output, so `MAIL_MODE=log` is for test only. |
| Rollback | Switch off `CLUB_SITE_ENABLED` and redeploy the previous commit; the club schema is additive and unused when off. See CUTOVER.md for the production path. |

## Vercel assumptions still in active paths (inventory, not changed)

`production-application-access-activation.yml` and `production-access-v2-recovery.yml` compare `VERCEL_GIT_COMMIT_SHA` with the governed SHA; `conformance.yml` waits for an exact-head Vercel deployment on four named PR branches; `vercel.json` carries rewrites (read by `server/index.mjs`) and crons. These are exact-release controls. They should be re-pointed at `RAILWAY_GIT_COMMIT_SHA` and Railway deployment status through the executive-approval path, with CI never authorizing its own production release. This branch adds a CI step but **no** deploy step and no automatic production authorization.

## Deployed to `test` (2026-12-27), and how to undo it

Only the `test` environment (`ba7d32c1-670f-44a1-89f6-42a1b0eb6c7a`), service `web` (`bfbb43cb-c634-4145-b1a6-22a12e9af2c8`). `Live` was not touched.

| | Before | After |
|---|---|---|
| Source | `handshakemallmarketing/WorkersFoodClub`, default branch (`main`, last deploy `b1b252af`) | same repo, branch `integration/workersfoodclub-consolidation` |
| Variables | `ANNUAL_MEMBERSHIP_FEE_MINOR, APP_ENV, CRON_SECRET, DATABASE_URL, EMPLOYEE_SESSION_SECRET, MEMBER_AUTH_PREVIEW_EXPOSE_CODE, MEMBER_AUTH_PREVIEW_FIXED_OTP, OFFER_INTENT_WRITES_ENABLED, OIDC_AUDIENCE, OIDC_BROWSER_PROVIDER, OIDC_ISSUER, OIDC_JWKS_URI, PREVIEW_API_AUTH_SECRET, PRODUCTION_APPLICATION_ACCESS_ENABLED, RATE_LIMIT_DEBUG, SITE_PASSWORD` (unchanged) | plus `CLUB_SITE_ENABLED=true`, `PUBLIC_ORIGIN=https://web-test-85b0bc18.up.railway.app`, `MAIL_MODE=log`, `TURNSTILE_SITEKEY` and `TURNSTILE_SECRET` set to Cloudflare's published always-pass **test** keys |
| Build / start / pre-deploy | `pnpm install --frozen-lockfile && pnpm build` / `pnpm start` / `node scripts/migrate.mjs` | unchanged |

Isolation checked before deploying: `APP_ENV` is non-production, the site-password gate answers 401 on every path, `DATABASE_URL` points at the test Postgres service, and no Live variable or service was read or written.

Rollback: set the service source branch back to the default branch (`connect-service-source`, same repo, no branch) or redeploy deployment `c89bfd3f-de77-4f37-971f-3e6a82f5c0dc` (last known good, `main` at `b1b252af`); delete the five added variables. The club schema (`club.*`) that the new build creates in the test database is additive and can stay.

Deployment history on `test` (source always pinned to one commit, so pushes never deploy by themselves):

| Deployment | Commit | Status | Note |
|---|---|---|---|
| `c89bfd3f-de77-4f37-971f-3e6a82f5c0dc` | `b1b252af` (`main`) | REMOVED | previous configuration, **rollback target** |
| `9aedcbec-3cb0-4070-9e73-4a20a9a9a221` | `c39a39ac` | REMOVED | |
| `5d8f4cd8-a1e1-4106-9372-a6d8a8468e99` | `c09bbe00` | REMOVED | |
| `f8bedbfb-36c8-487b-9c8e-d4fecabb8507` | `9884130c9847270d9faef5179cf9ec4ec76b50de` | REMOVED | employee-path candidate (server side) |
| `25bc935f-97c7-426c-99de-1e1fbfd7c886` | `01dfdba31e8d1dc7ed907f4e625295e99e770335` | REMOVED | previous candidate (employee entry interface); **second rollback target** |
| `f1f70830-6b26-4951-b47f-5bbcb7ebdb31` | `ec51d1936c8912ab040dd625d59cbae6693a07b3` | SUCCESS (built, migrated, started; 2026-12-27 18:33 UTC) | **current certification candidate**: migrated-account confirmation, hosted certification orchestrator |

Deployed SHA = `ec51d1936c8912ab040dd625d59cbae6693a07b3`. The source stays pinned to that one commit on branch `integration/workersfoodclub-consolidation` (a first staging attempt that would have switched the branch to `main` was discarded before anything was committed; the committed patch changes only the commit). Variables, build, start and pre-deploy commands are unchanged.

**Hosted-runtime status: NOT verified.** What was observed on the deployed site: `/api/build-info` and `/api/db-health?probe=isolation-evidence` answer 401 without the password (the site gate is closed, hosted evidence for J01). Everything past the gate needs two things this session does not have:

1. **The test-site password** (`SITE_PASSWORD` on service `web`). The Railway connector returns variable names only. It was not read, guessed, reset or changed, and the gate was not weakened.
2. **An execution location that can reach the test database.** `Postgres` in `test` has no public TCP proxy (`list-tcp-proxies` returned none, 2026-12-27), so it is reachable only on Railway's private network. `railway run` is a local process with injected variables and cannot reach a private-only database. Exposure was deliberately not changed. The orchestrator therefore has to run inside Railway's network (for example a one-off shell on the `web` service, or an authorized Railway-hosted execution), where `DATABASE_URL`, `PREVIEW_API_AUTH_SECRET` and `SITE_PASSWORD` already exist and never have to be copied anywhere.

How certification runs once both exist (single process; no secret is printed, put in argv or a URL, written to a file, or `eval`ed): `APP_URL=https://web-test-85b0bc18.up.railway.app EXPECTED_COMMIT_SHA=ec51d1936c8912ab040dd625d59cbae6693a07b3 node scripts/certify-hosted.mjs` with `DATABASE_URL`, `PREVIEW_API_AUTH_SECRET` and `SITE_PASSWORD` taken from the service's own environment. It proves isolation first (see CERTIFICATION.md), seeds labelled synthetic identities, runs the release verifier and the remote browser suite as children with credentials only in their environment, checks the database effects, removes everything it created, and prints a sanitized JSON report. The browser suite needs Chromium via Playwright, which the service image does not contain: run the orchestrator from an environment that has both Playwright and private-network reach, or split it (database steps inside Railway; browser steps wherever Playwright exists) under the executive's chosen mechanism. This is a decision for the owner, not something this branch changes.

Local evidence (clearly not hosted): the same journeys, J01 to J29, ran in Chromium against a local server and throwaway PostgreSQL (47 checks), and the orchestrator itself was rehearsed against a local scratch server (`tests/node/certify-hosted.test.mjs`, 4 tests).

## Scheduling (renewals, retention purge)

Nothing is scheduled by this branch, and no production job is enabled. The scripts exist and are guarded: `scripts/run-renewal-cron.mjs` does nothing unless `RENEWAL_CRON_ENABLED=true` (and then needs an https `APP_URL` and `CRON_SECRET`); `scripts/run-offer-intent-purge.mjs` likewise answers "switched off" (both checked 2026-12-27, exit 0). When approved, each runs as its own Railway cron service in one environment only: renewal `0 6 * * *`, purge `0 4 * * *` (the old `vercel.json` times, UTC), start command `node scripts/run-renewal-cron.mjs` / `node scripts/run-offer-intent-purge.mjs`, same repo and branch as `web`. At cutover remove the `vercel.json` crons in the same change so two schedulers never run, and enable the Live job only through the production-enable approval.

## Release verification

`scripts/verify-railway-release.mjs` (read-only; tests in `tests/node/verify-railway-release.test.mjs`) compares the commit the running service reports at `/api/build-info` (`RAILWAY_GIT_COMMIT_SHA`) with an expected 40-character id and, optionally, the environment name. It authorizes nothing and deploys nothing. The existing exact-release controls and the production approval boundary are unchanged.

## Browser suite against the isolated Railway URL

`tests/e2e/club-browser.mjs` has a remote mode: `BASE_URL=https://<test domain> SITE_PASSWORD=... [EXPECTED_COMMIT_SHA=<40 hex>] [MEMBER_TEST_TOKEN=<token of a synthetic test member>] [EMPLOYEE_TEST_TOKEN=<synthetic preview API token, catalog scope only>] [SUPPORT_TEST_TOKEN BROADCAST_TEST_TOKEN EXPIRED_TEST_TOKEN VALID_MEMBER_TOKEN REVOKED_MEMBER_TOKEN CROSSWALK_FIXTURES: set only by `scripts/certify-hosted.mjs`, which owns the fixtures] NODE_PATH=$(npm root -g) node tests/e2e/club-browser.mjs`. Credentials come from the environment only; they are never printed (error text is scrubbed), never placed in a URL, and sent only to `BASE_URL`. The run refuses a non-https or non-bare URL, the production domains, and any site whose `/api/build-info` reports `production` or no environment. It uses the real password form and also proves that no password and a wrong password stay blocked, so it cannot weaken or bypass the gate. Without `MEMBER_TEST_TOKEN` it runs the unauthenticated and adverse checks only and says what it skipped. The tokens are minted and revoked by `scripts/certify-hosted.mjs`; nobody constructs or pastes one. No real member is used.
