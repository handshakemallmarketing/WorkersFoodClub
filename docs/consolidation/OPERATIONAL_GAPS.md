# Operational gaps register (reconciled 2026-12-27, read-only evidence)

Nothing in this register was changed in Railway, Vercel, Cloudflare or DNS. Production data was not read or written.

| Gap | Verified fact | Status / gate |
|---|---|---|
| Live backups | Railway Live has `live-db-backup` (`0 3 29 2 *`) and `live-backup-watch` (`20 15 29 2 *`). That cron fires only on 29 February: once every four years. The next leap day is 2028-02-29, so 2027 has no run at all. It gives no daily protection, and the watchdog shares the same cadence, so it cannot report a missing backup in between. | OPEN production gate. A schedule alone is not backup certification. |
| Test backups | The same job on the `test` environment is `0 3 * * *` (watch `20 15 * * *`; `d1-backup` `30 3`, `d1-backup-watch` `40 15`). `db-backup` last finished 2026-12-27T03:01Z with status SUCCESS. Bucket contents and a restore of those dumps were not inspected in this milestone. | Evidence that the scheduler ran; not evidence that the dumps restore. |
| Restore | `backup/restore-verify.sh` (new) restores a dump into a throwaway database on an isolated server and runs integrity checks (`backup/restore-checks.sql`). Rehearsed locally on a migrated scratch database (`tests/node/backup-restore-verify.test.mjs`, 4 tests). Never run against the Railway bucket or Live. | PREPARED, not exercised on real dumps. Rollback stays PROVISIONAL (G17). |
| Live application | The Live environment contains only `live-postgres`, `live-db-backup` and `live-backup-watch`. There is no `web` service in Live. | Nothing application-level serves from Live today. |
| Renewal and purge jobs | `config/jobs.json` (formerly Vercel crons): `membership-renewal-cron` `0 6 * * *`, `offer-intent-purge` `0 4 * * *`. Runner scripts exist (`scripts/run-renewal-cron.mjs`, `scripts/run-offer-intent-purge.mjs`), do nothing unless `RENEWAL_CRON_ENABLED` / `OFFER_INTENT_PURGE_ENABLED` is `true`, and call the app over https with `CRON_SECRET`. No Railway cron service exists for them. | OPEN: Railway cron services need approval (package below). |
| Overlap of schedulers | Two concurrent runs of each handler were tested against a real migrated database (`tests/node/cron-concurrent-execution.test.mjs`). **Defect found by CI and fixed:** with two renewal runs at once, the loser's `INSERT … ON CONFLICT DO NOTHING` returned nothing and its same-statement lookup could not see the winner's row, so it threw `ANNUAL_SUBSCRIPTION_INVOICE_NOT_CREATED` and the handler answered 503. No duplicate invoice was possible (the `UNIQUE (membership_id, subscription_year)` key held), but the run aborted partway. `lib/membership-annual-invoice.js` now re-reads in a fresh statement; a deterministic test fails on the old code and passes on the new one. Purge is idempotent. | Data-safe and now retry-safe if both schedulers fire. Single ownership is still the rule. The fix changes a runtime file, so it is covered by CI and local tests only, not by a hosted run. |
| Migration ownership and cutover | `scripts/migrate.mjs` records applied files in `schema_migration`. Cutover order against the club import is in MIGRATION.md and CUTOVER.md, not rehearsed on production data. | OPEN. |
| Rollback after new writes | Code rollback is possible; data written under new schema or identities is not undone. | OPEN (G17 provisional). |
| Employee identity provider | Production OIDC wiring not verified here. | OPEN: owner decision and credentials. |
| Privacy text, R2, email delivery, former-admin grants | Decisions not recorded. No real sends were made. | OPEN: owner decisions. |

## Vercel exposure (HISTORICAL, 2026-12-27; Vercel is disconnected by the owner and is not an active blocker; see `LEGACY_VERCEL.md`)

| Question | Finding | Confidence |
|---|---|---|
| Production deployment after the #184 merge | `dpl_2H1zcHEgxRUKKrDtkoWaXNBNsb4a`, target production, state READY, created 2026-12-27T22:14:54Z, from `main` commit `cc03c66f21a9e41ba8a5ed6dcba81b50c969a9a5`. | Observed. |
| Production trigger | The Vercel GitHub integration builds every push to `main` as a production deployment. This is not a GitHub workflow; it is the integration. | Observed (deployment metadata `githubCommitRef: main`). |
| Domains | Only `workers-food-club.vercel.app` (plus the team and branch aliases). No custom domain. | Observed. |
| Access protection | SSO protection on all deployments except custom domains; no password protection; no IP allowlist. | Observed. |
| Current state | The latest deployment (`dpl_C74RAcjtjyBdwLdxoxrcmKsBBmz4`, 23:37Z) is BLOCKED. The owner reported pausing the project; the project record shows an update at 23:36Z. | Consistent with the owner's statement; no explicit paused field was read. |
| Application gate | `PRODUCTION_APPLICATION_ACCESS_ENABLED` is `false` for production (updated 2026-09-27). The cron handlers call the same gate first, so they refuse while it is false. `PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA` is `31656c8…`, which is not `main`; its comment says a workflow `production-sha-gate-sync.yml` keeps it synchronised, and that workflow does not exist in the repository. | Observed. The stale value is harmless while the gate is false. |
| Which database (legacy Vercel `DATABASE_URL`) | **Observed (non-secret metadata only; nothing decrypted):** the project has two separate `DATABASE_URL` records, one for `production` and one for `preview`, both `sensitive`/write-only (values unreadable by design). Neither carries a `configurationId`, and the project lists **no installed integrations** (`list_integration_configurations`, project view: empty), so they were set by hand, not provisioned by a marketplace database integration. Created 2026-09-15 12:10 UTC; last updated 2026-09-18 11:12:35 (production) and 11:13:07 (preview) UTC, 32 seconds apart, which is consistent with, but does not prove, the same value being written to both. **Connectivity tested:** on the Railway side only: `list-tcp-proxies` returned none for the test `Postgres` and for `live-postgres`, so neither has a public endpoint a Vercel function could reach. **No connection to the stored value was attempted** (it cannot be read, and the project is paused). **Not established:** what the value references. It could be an external managed database, a database that no longer exists, a stale or invalid string, or something reached by a mechanism not visible from here. The code's database driver is Neon-compatible, but driver compatibility says nothing about the provider, and this document does **not** conclude it is Neon. Whether production and preview share one database, and whether it holds real records, is unknown. | **Open. Blocker, precisely:** the two values are write-only in Vercel, so the target can be learned only by (a) the owner or an editor who knows where they were created, or (b) re-entering a known value; neither this session nor the integration may read it. Until then it must be treated as a possible data store of unknown content: no deletion of any Vercel project, storage or variable, and the `vercel.json` crons stay unmigrated, until it is identified and reconciled. |
| Production pause | The production deployment `dpl_2H1zcHEg…` (`cc03c66f`) answers HTTP 503 `DEPLOYMENT_PAUSED` when fetched. A preview deployment (`e90b4c44`) still serves. | Observed. |
| Preview data access | Preview has its own `DATABASE_URL`, plus `MEMBER_AUTH_PREVIEW_EXPOSE_CODE=true` and a fixed OTP (plain values, preview target only). If the preview database were shared with real data, a fixed OTP on a preview URL would be a risk; previews are SSO-protected. | **UNRESOLVED** (depends on the database question). |
| External providers | Paystack keys (production and preview, sensitive; test or live mode unreadable), OIDC issuer/audience/JWKS (production and preview), `EMPLOYEE_SESSION_SECRET` (production; Vercel flags it `readable-secret`). `CRON_SECRET` and `MEMBERSHIP_RENEWAL_AUTHORITY_TOKEN` carry comments marking them temporary placeholders to be rotated. | Observed. Recommend rotation before any production use. |
| Did the crons execute | Vercel runtime logs for the last 24 hours show only `/api/db-health` (3) and `/api/member-offers` (3); no cron path. Log retention is short, so earlier executions cannot be ruled out. While the gate is false they would refuse anyway. | Configured, not observed executing. |
| Release workflows that depend on Vercel | `production-access-v2-containment`, `-recovery`, `-recovery-guard`, `production-application-access-activation` and `rc3-production-identity-config-preflight` use `VERCEL_TOKEN`, write Vercel environment variables through its API, or run `vercel deploy --prod`. `conformance` waits for Vercel commit statuses only on four named legacy branches. The activation workflow triggers only on branch `sw1-production-application-access-activation-gate` with an exact commit message, not on `main`. | Observed. **Retiring Vercel removes the containment and recovery controls unless they are replaced.** |
| `vercel.json` | Deleted. Rewrites and redirects moved to `config/routes.json` (read by `server/index.mjs`); job definitions to `config/jobs.json`. | Done, tested. |

## Transition to GitHub (source), Railway (application and jobs), Cloudflare (DNS, protection, approved storage)

Prepared only. Each step needs its own approval; none has been executed.

1. **Railway cron services, in `test` first.** Create `renewal-job` (`0 6 * * *`, start `node scripts/run-renewal-cron.mjs`) and `purge-job` (`0 4 * * *`, start `node scripts/run-offer-intent-purge.mjs`) from this repository, restart policy never, no domain. Variables: `APP_URL` = the test `web` https address, `CRON_SECRET` by reference to `web`, `RENEWAL_CRON_ENABLED=true` / `OFFER_INTENT_PURGE_ENABLED=true` in `test` only. Verify: trigger once, read the log (counts only), check the test database. Rollback: delete the two services. (An earlier attempt created two empty services and deleted them again before any deployment, when the assignment scope narrowed.)
2. **Backup cadence.** Change `live-db-backup` to `0 3 * * *` and `live-backup-watch` to `20 15 * * *` (the `test` environment already uses these). Verify by the next run's deployment status and by the restore exercise below. Rollback: restore the previous cron expressions.
3. **Single scheduler owner.** Enable the same two services in Live with Live's own `CRON_SECRET` only after step 1 is verified in `test`. There are no Vercel crons to remove. Verify: Railway logs one run per day per job. Rollback: set the Railway flags back to unset.
4. **Release controls.** Railway equivalents exist (`RELEASE_CONTROL_RAILWAY.md`): containment writes only OFF, enabling access stays a hand-entered Railway variable, per the repository policy. First use is a supervised read-only dry run.
5. **Vercel.** Not part of this plan. See `LEGACY_VERCEL.md`.
6. **Cloudflare.** DNS and protection are not changed by any step above; custom-domain cutover is a separate approval (CUTOVER.md).

## Backup and restore exercise (separately approvable)

Scope: restore the newest dump from the **test** backup bucket into a throwaway database on an isolated server, never into Live or the test database itself.

| Stage | Criterion |
|---|---|
| Fetch | Newest object exists, is non-empty, was written within 36 hours (the existing watchdog threshold). |
| Restore | `pg_restore --exit-on-error` completes; a partial restore is a failure. |
| Schema | All canonical tables present; `schema_migration` lists every file in `packages/durability/sql` (compare the count and the names, not only non-empty). |
| Integrity | `backup/restore-checks.sql`: unique member numbers, no orphan memberships or grants, at most one ACTIVE membership per participant, grant times ordered. |
| Application | Start the application against the restored copy in an isolated test service and run the backoffice and release-verifier checks that the local test performs (`search`, person detail, counts equal to the source). |
| Evidence | Report only names, counts and PASS/FAIL; no URLs, no row data. |
| Cleanup | Scratch database dropped; isolated service deleted. |

Only after this passes on the test bucket would the same exercise be proposed for Live dumps, and only after Live has a daily schedule. Until then rollback is not described as proven.

## Production-readiness register (next milestone; not part of the certification PRs)

Railway is the application host; Cloudflare provides DNS, protection and approved storage; Vercel is retired legacy cleanup (`LEGACY_VERCEL.md`), not a hosting option. Live payments, credit expansion and draft #163's unresolved economic scope are outside this register.

| Gate | State | Needed before cutover |
|---|---|---|
| Real employee identity-provider verification | preview authentication only; no real employee grant exists | verify the real provider end to end, then a separately approved grant |
| Backups and isolated restore | backup services exist in the test project; no restore exercised | an isolated restore with row-count and digest comparison |
| Railway renewal and purge jobs, single scheduler ownership | jobs implemented; not scheduled | exactly one scheduler owner (not Vercel cron, not the legacy Worker); owner-approved activation |
| Email and R2 validation | simulated mail; storage not exercised on Railway | one approved sender and bucket check with synthetic data |
| Migration reconciliation and incoming writes | tooling and crosswalk exist; counts not reconciled against a frozen source | a reconciliation on the final snapshot and a write-freeze or delta plan |
| Privacy and operator approval | wording drafted (`PRIVACY_WORDING.md`) | owner and operator sign-off |
| Domain cutover and legacy Worker retirement | not started; the Worker stays untouched | `CUTOVER.md` steps, one at a time, each separately approved |
| Rollback after Railway accepts writes | functional rollback proven; production rollback after new writes is not | a reconciliation procedure; treat cutover as one-way until it exists |

**Survey and outreach inventory (read-only; no feature work here).** `api/product-request-survey.js` exists (member product-request survey, table `member_product_request_survey`, listed in `docs/governance/GO_LIVE_REGISTER.md`). No outreach sender or campaign tooling is present in `api/`, `lib/` or `public/`; outreach would be member communication and needs its own approval. It is not changed by #185 or #186.

## Current enterprise operational gaps (2026-12-30)

The [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) and E1–E9 now control M05; previous observations remain dated. Open gates: business-plan check and actual ruleset activation, client workspace browser failure (#220), canonical multi-member checkout/settlement, catalog/physical stock authority and parity, D1/identity and survey reconciliation, single scheduler ownership and backup/restore evidence, retirement without weakened release controls, independent frozen-candidate hosted certification and recoverable cutover. A closed inventory issue or passing conformance does not close any of these items. Do not infer live service state from old records; re-probe approved metadata privately. No activation or live write authorized.
