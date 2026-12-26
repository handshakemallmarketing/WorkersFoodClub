# Club site (Cloudflare Worker ported to Node + Postgres)

Runs the Workers Food Club sign-up site on Railway so it can run beside the main app.

**Status: work in progress, NOT current.** `worker.mjs` is a snapshot of the live Cloudflare Worker `workersfoodclub`
read on 2026-12-26 between about 19:08 and 19:50 UTC (the Worker was being re-uploaded during that time, so the snapshot may
mix versions). By 19:55 UTC the live Worker was at version 35 and had grown from 55 KB to 73 KB: new routes
(`/confirm-email`, `/admin/sessions`, `/admin/audit`, `/api/account/update|password|email`, `/api/members/disable`,
`/api/sessions/revoke`) and a new `audit_log` table. None of that is here. Do not cut live over to this until it is
re-ported from a frozen version.

## What maps to what
| Worker binding | Here |
|---|---|
| `DB` (D1) | Postgres schema `club` (`schema.sql`), through `shim.mjs` (`?` to `$n`, `last_row_id`, `UNIQUE` errors, batch = transaction) |
| `EMAIL` | Cloudflare Email Sending REST API (`CF_API_TOKEN`, `CF_ACCOUNT_ID`); `MAIL_MODE=log` prints mail instead (test copies) |
| `IMAGES` (R2) | any S3 bucket (`S3_BUCKET`, `S3_ENDPOINT`, `AWS_*`) |
| `RL_*` | in-memory limiters, same limits (signup 3/min, forgot 3/min, login 10/min). Run ONE instance. |
| `cf-connecting-ip` | set by `server.mjs` from `x-real-ip`; a client-sent value is discarded |
| Turnstile | `TURNSTILE_SITEKEY`, `TURNSTILE_SECRET` (Cloudflare's published test keys work for a test copy) |

## Environment
`DATABASE_URL`, `PUBLIC_ORIGIN` (required; exact https origin, no trailing slash: the Worker checks the Origin header against it),
`PORT`, `SITE_PASSWORD` (optional HTTP Basic gate for test copies), `MAIL_MODE`, `CF_API_TOKEN`, `CF_ACCOUNT_ID`,
`TURNSTILE_SITEKEY`, `TURNSTILE_SECRET`, `S3_*`.

## Tests
`TEST_DATABASE_URL=postgres://... npm test` (any empty database; it drops and recreates the `club` schema).
14 end-to-end tests: signup, verify, login, lockout, rate limits, votes, admin, CSV import, password reset, delete, gate.

## Privacy policy text
`worker.mjs` still says the site runs on Cloudflare. That is wrong once it runs here and must be updated before anyone real uses it.
