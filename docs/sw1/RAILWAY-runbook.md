# Running WorkersFoodClub on Railway

## Settings are entered in Railway, not in the repository
Railway has deprecated `railway.json` / `railway.toml`, and new services cannot use them. Set these in each service's settings. Connect services to the GitHub repository: a deployment uploaded from a computer has no `RAILWAY_GIT_COMMIT_SHA`, so live access stays refused.

| Service | Build command | Start command | Schedule | Public address |
|---|---|---|---|---|
| web | `pnpm install --frozen-lockfile && pnpm build` | `pnpm start` | none | yes |
| renewal-job | none needed | `node scripts/run-renewal-cron.mjs` | `0 6 * * *` (UTC) | no |

Set the renewal job's restart policy to "never".

## Environments
Keep test and live in separate Railway environments, each with its own database. The test database is a separate Neon database or branch, never the live one.

### web
| Variable | Test | Live |
|---|---|---|
| `APP_ENV` | `preview` | `production` |
| `SITE_PASSWORD` | long random value | not set |
| `DATABASE_URL` | test database | live database |
| `CRON_SECRET` | 32+ random characters | different value |
| `PRODUCTION_APPLICATION_ACCESS_ENABLED` | not set | not set until approved |
| `PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA` | not set | not set until approved |
| `PAYSTACK_SECRET_KEY` | `sk_test_…` only | not set until payments are approved |

Also copy the sign-in, session and phone-code variables the app already uses (`GOOGLE_*`, `OIDC_*`, `EMPLOYEE_SESSION_SECRET`, `PREVIEW_API_AUTH_SECRET` (test only), the SMS provider's values, `MAILERLITE_API_KEY`). Never set `VERCEL*` variables or `RAILWAY_GIT_COMMIT_SHA`.

### renewal-job
`APP_URL` (the web service's `https://` address), `CRON_SECRET` (same as web), `RENEWAL_CRON_ENABLED=true`. Leave `RENEWAL_CRON_ENABLED` unset on live until cutover, so two daily jobs never run against one database. A live site that is still closed answers the job with an error; that is expected.

## Test-site password
Every environment whose `APP_ENV` is not `production` asks for `SITE_PASSWORD`. Only the renewal route is exempt. Outside services, such as Paystack test webhooks, cannot reach the test site.

## Phone-code providers
The settings page cannot save secrets. Set them as variables, redeploy, then enter the same values on the settings page to register them, test, and activate.

The provider record lives in the database. If Railway live shares a database with the site still serving members, use identical provider values on both. Registering different ones stops phone codes on the other site, so change providers only at cutover.

## Sign-in
Add each new address to the Google and OIDC allowed origins and redirect addresses. Check phone code delivery with a real handset.

## Rollback
Vercel stays unchanged until Railway has passed. To go back: point the address at Vercel, set `RENEWAL_CRON_ENABLED` off on Railway, and confirm Vercel's daily job is on.

## Approving a version for live members
Only Will does this, by hand, in Railway. No GitHub workflow may set either variable (the workflow check catches the common ways, not every one).

1. Choose the commit on the test site and record it in a new file, `docs/governance/PRODUCTION_APPLICATION_ACCESS_ACTIVATION-RAILWAY-v1.json`: the commit, who approved it, the date, and `"revoked": false`.
2. On the live `web` service, set `PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA` to that commit and `PRODUCTION_APPLICATION_ACCESS_ENABLED=true`.
3. Deploy that commit. Any other commit is refused.

Turn automatic deploys off on the live services first, and deploy by hand. Otherwise the next push replaces the approved commit and the live site refuses members.

To withdraw approval, remove `PRODUCTION_APPLICATION_ACCESS_ENABLED`, redeploy, and set `"revoked": true` in the record. The existing activation, rollback and rehearsal workflows act on Vercel only.
