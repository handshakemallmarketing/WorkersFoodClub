# WorkersFoodClub: move from Vercel to Railway

Status: draft for Will's approval. No app code or hosting has been changed.
Based on the public `main` branch (latest commit 2026-10-07). The live deployment and Vercel settings were not inspected.

## Intent
Host the app on Railway without loosening any safeguard. The reason for the move has not been stated.

## Goals
- Every current page, address and API route works on Railway.
- A separate test site and live site.
- With settings missing or mistyped, the app refuses instead of opening up.
- Only an approved version of the code can serve live members.

## Non-goals
- Turning on real payments or opening membership.
- New features, the pilot feature cuts, or a redesign.
- Moving the database. It stays on Neon.

## Anti-goals
- Faking Vercel's settings on Railway.
- Test tools (sandbox payments, fixed phone codes) reachable on the live site.
- Two daily renewal jobs running against the same database.

## Approaches
| Approach | Trade-off | Verdict |
|---|---|---|
| 1. Proper port: a small server runs the existing handlers; our own environment setting replaces Vercel's | More work; safeguards stay explicit | **Chosen by Will** |
| 2. Quick port: set Vercel-style variables on Railway | Less code; one wrong value changes what is unlocked, and the release lock is faked | Rejected |
| 3. Rebuild on a web framework | Cleanest result; too large for a pilot | Rejected |

## What depends on Vercel today
- About 60 files in `api/`, written as Vercel functions.
- Page rewrites and the daily 06:00 UTC renewal job (`vercel.json`).
- `VERCEL_ENV` decides what is test-only and which sign-in method applies.
- The release lock compares the approved commit with Vercel's commit value. Off Vercel it is **skipped** if production access is enabled.
- The settings page saves provider secrets through Vercel.
- GitHub workflows and check scripts for activation, rollback and rehearsals.

## Design
1. **Server.** One Node service serves `public/`, reproduces the rewrites, and routes `/api/<name>` to the existing handler. It supplies the request and response behaviour the handlers expect, including the untouched request body for the payment rehearsal route.
2. **Environment.** One setting, `APP_ENV`, is `production` or `preview`. All environment checks read it through one helper. Any other value, or none, refuses API requests.
3. **Release lock.** Live access requires the approved commit to equal the commit Railway reports (`RAILWAY_GIT_COMMIT_SHA`). If either is missing, refuse. That value is never typed in by hand. A new approval record is needed for Railway.
4. **Database.** Neon stays. The test site uses its own database or branch, never the live one. The database driver is listed in `package.json` instead of added during the build.
5. **Daily job.** A Railway scheduled job calls the renewal route with `CRON_SECRET`. It stays off for live until cutover.
6. **Secrets.** Set in Railway's variables. Saving secrets from the settings page is disabled. (Builder's-check call.)
7. **Test site.** Railway has no Vercel login wall here, so the whole test site sits behind a shared password. (Builder's-check call.)
8. **Sign-in and addresses.** Update the Google and OIDC sign-in settings for the new address. Phone code delivery is checked with a real handset.
9. **Automation.** Replace the Vercel-specific workflows and checks. Do not delete a safeguard check without a Railway equivalent.

## Order of work
1. Server and `APP_ENV`, with tests. The current Vercel site is left alone.
2. Test site on Railway with test data.
3. Release lock and workflows.
4. Live site deployed but closed.
5. Cutover, only on Will's separate approval.

Merging changes to `main` may redeploy Vercel. Work stays on a branch until Vercel's behaviour under the new setting is settled, including setting `APP_ENV` there if it stays up.

## Done when
- The existing conformance suite passes.
- Every route and page answers on the test site as expected.
- Tests show a missing or wrong `APP_ENV` refuses, and an unapproved commit refuses.
- Test tools refuse on the live setting.
- A phone walk-through works: join, code, test payment, order, pickup code.

## Rollback
Keep Vercel unchanged until Railway has passed. To go back, point the address at Vercel and switch the daily job back. Removing Vercel is a separate decision.

## Left to the builder
Server library, file layout, adapter and test details, Railway service configuration.

## Needed from Will
- Push access to the repository and use of the Railway account.
- The web address to use, if there is a custom one.
