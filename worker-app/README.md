# Club site (Cloudflare Worker ported to Node + Postgres)

Ports the legacy website account, price-list and member-facing information surfaces to Railway beside the canonical WorkersFoodClub operating application. The enterprise organizes household demand and coordinates supply to improve purchasing power and price resilience; the legacy site is not the enterprise or membership authority.

**Status: ported from Cloudflare Worker version 42** (`7535c8dd-051e-4ac6-a5c1-c0facc63c36d`, captured 2026-12-27). The frozen
snapshot and its provenance are in `source/cloudflare/`; `worker.mjs` is generated from it by `node tools/port-worker.mjs` and must not be edited
by hand (`--check` runs in CI). The consolidation plan, feature register, migration and cutover documents are in `../docs/consolidation/`.
It can run alone (`node server.mjs`) or be mounted into the main server with `CLUB_SITE_ENABLED=true` (`mount.mjs`). The source snapshot is immutable historical evidence. `node tools/port-worker.mjs --legacy-copy` prints a count-checked copy-only candidate for a separately approved legacy Cloudflare release; it never uploads anything.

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
`npm test` runs every file in `test/` one at a time (they share one scratch database and refuse any database whose name does not contain test, canon, scratch or rehearsal): signup, login, lockout, rate limits, votes, admin, CSV import, reset, delete, gate (`app.test.mjs`); announcements, email once, unsubscribe, events, .ics, login history, sessions, disable, account self-service, audit (`features.test.mjs`); the D1 migration rehearsal and identity crosswalk (`migration.test.mjs`). Set `CANON_DATABASE_URL` to a database prepared with `node scripts/migrate.mjs` to include the real-schema crosswalk test.

## Privacy policy text
The privacy text now names Railway and Cloudflare. It has not had owner or legal review and must before anyone real uses it.
