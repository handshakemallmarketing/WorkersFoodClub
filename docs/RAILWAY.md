# Running on Railway

`pnpm start` runs `server.mjs`: it serves `public/`, routes `/api/<name>` to `api/<name>.js`, answers `/healthz`, and runs the two scheduled calls. Nothing depends on Vercel at runtime.

## Service settings (Railway dashboard)
- Build: `pnpm install --frozen-lockfile && pnpm build`
- Pre-deploy: `node scripts/migrate.mjs`
- Start: `pnpm start`
- Health check path: `/healthz`
- Replicas: **1**. The scheduler runs inside the web process; a second replica would run each job twice.

## Variables
| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | Railway Postgres (use the private `*.railway.internal` URL from the web service). |
| `APP_ENV` | `production`, or `test` / `preview` / `staging` (all behave as preview), or `development`. Unset or unrecognised leaves preview-only features off. |
| `PRODUCTION_APPLICATION_ACCESS_ENABLED` | `true` to open the application. In `production` the exact commit must also equal `PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA` (Railway supplies `RAILWAY_GIT_COMMIT_SHA` for GitHub deploys; a deploy made with `railway up` has none and stays closed). |
| `CRON_SECRET` | Bearer the scheduler sends; also what the cron endpoints check. |
| `SITE_PASSWORD` | Optional. When set, every page and `/api` call needs the password cookie (the scheduler's own calls are exempt). |
| `OFFER_INTENT_WRITES_ENABLED` | `true` to accept offer-intent answers in production. |
| `CRON_ENABLED=false` | Turns the scheduler off. |
| `TRUST_PROXY_HOPS` | Proxies in front of the app (default 1). The client address is the entry that many places from the right of `X-Forwarded-For`. |

`APP_ENV`, `RAILWAY_GIT_COMMIT_SHA`, `RAILWAY_PUBLIC_DOMAIN` and friends are copied onto the legacy `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA`, `VERCEL_URL` names at start-up (`lib/runtime-env.js`) because the handlers and their policy tests read those names.

## Schedule (UTC)
`0 6 * * *` `/api/membership-renewal-cron` and `0 4 * * *` `/api/offer-intent-purge`, defined in `lib/http-runtime.js`.

## Migrations
`scripts/migrate.mjs` checks every file against `MANIFEST.sha256`, applies the ones not yet recorded in `schema_migration`, and takes an advisory lock. A database that already has the schema but no `schema_migration` table is refused until you set `MIGRATE_BASELINE_THROUGH` (for example `039`) for one deploy; then remove it.
