# Operational gaps register (verified 2026-12-27, read-only)

| Gap | Verified fact | Status / gate |
|---|---|---|
| Backups | Railway Live has `live-db-backup` (cron `0 3 29 2 *`) and `live-backup-watch` (`20 15 29 2 *`): 29 February, so effectively never on a normal date. Last deployments are from branch `railway-move`, commit `b2dd9957`. No restore evidence found. | OPEN production gate. Schedule alone is not certification. |
| Restore | none exercised | OPEN. Rollback is not proven. |
| Renewal and purge jobs | `vercel.json` crons: `membership-renewal-cron` 06:00 and `offer-intent-purge` 04:00 daily. Railway has no equivalent scheduler configured. | OPEN: decide the single runner. |
| Duplicate-job risk | A Vercel project `workers-food-club` exists with a READY **production** deployment created 2026-12-27 (after the #184 merge to main) on `*.vercel.app` domains, SSO-protected. Vercel crons therefore may be live there while Railway Live also holds the database. | OPEN, needs owner decision: confirm what database that deployment points to, then disable one side. This also means main auto-deploys to Vercel production, contrary to the "no automatic production deployment from main" rule; I did not change it. |
| Migration ownership and cutover | `scripts/migrate.mjs` runs migrations; who runs it at cutover, and in what order against the club import, is described in MIGRATION.md and CUTOVER.md but not rehearsed on production data. | OPEN. |
| Rollback after new writes | Code rollback is possible; data written under new schema/identities is not undone. Proven locally for compatibility only; hosted behaviour of the rolled-back build not exercised (G17 provisional). | OPEN. |
| Employee identity provider | production OIDC wiring not verified here | OPEN: owner decision and credentials. |
| Privacy text, R2, email delivery, former-admin grants | decisions not recorded | OPEN: owner decisions; no real sends were made. |

## Update 2026-12-27: Vercel is being retired (owner statement)

Consequence: the daily renewal (06:00) and purge (04:00) crons defined in `vercel.json` stop when Vercel goes, and Railway has no scheduler for them. Gate: define Railway cron services (or an equivalent) for `membership-renewal-cron` and `offer-intent-purge`, with `CRON_SECRET`, and test them in the `test` environment before Vercel is removed. Until then nothing renews memberships or purges intents. Nothing was changed by me.

Owner-reported 2026-12-27: the Vercel project `workers-food-club` was paused by the owner. Not independently confirmed by me (the project record shows an update at 23:36Z but no explicit paused field). While paused, the renewal and purge crons do not run anywhere. The Railway cron gate above stays OPEN.
