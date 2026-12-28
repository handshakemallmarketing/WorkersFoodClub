# Hosting transition package (prepared, **nothing executed, nothing authorized**)

Goal: Railway is the only runtime and scheduler; Cloudflare keeps DNS, protection and approved storage; GitHub is the only source. This file is the dependency-checked plan. No Vercel setting, Railway setting, DNS record or job was changed to produce it.

## 1. Dependencies on Vercel, and the Railway equivalent
| Dependency | Where | Railway equivalent | State |
|---|---|---|---|
| Production deployments on every push to `main` | Vercel GitHub integration | Railway deploys only on explicit approval of an exact SHA (never automatic from `main`) | Equivalent exists for `web`/`web-pr185`; Live has no `web` service yet. **Gap.** |
| `vercel.json` rewrites | `server/index.mjs` | unchanged, read by the Railway server; `redirects` added this branch | Keep the file. Only `crons` becomes obsolete. |
| Crons `/api/membership-renewal-cron` 06:00, `/api/offer-intent-purge` 04:00 | `vercel.json` | Two Railway cron services calling the same handlers once each | Earlier empty services were deleted (verified). To be created only after approval; must not run while Vercel crons are live (double execution). Concurrency is safe (`cron-concurrent-execution.test.mjs`, renewal race fixed in `9a4f2d1`), but ownership must still be single. |
| Environment detection | `lib/app-environment.js` | `APP_ENV=production` or `preview` set explicitly on Railway | Test env sets it; Live must set `production` only at cutover. |
| Release workflows using `VERCEL_TOKEN` and writing Vercel env vars | five workflows (containment, recovery, recovery guard, activation, rc3 identity preflight) | Rewrite to read and set Railway variables by reference, same exact-SHA and executive-approval gates | **Not done.** They stay disabled-in-effect while Vercel is paused; deleting them needs its own approval and a replacement with a test. |
| Exact-SHA release verification | `/api/build-info` | Railway exposes the deployed commit; `certify-hosted.mjs` pins it | Works on Railway today (hosted run 3). |
| Auth callbacks, asset URLs, generated links | `PUBLIC_ORIGIN` | set to `https://workersfoodclub.com` at cutover; tests assert no Vercel/Railway hostname in canonical links | Local test only. |
| Preview deployments | Vercel previews | Out of scope here; treat separately. `web-pr185` plays that role on Railway. | |

## 2. Staged plan to stop redundant Vercel production work (each stage separately approved)
1. Keep the project paused (current state, observed 503). No change.
2. Owner reads Vercel `DATABASE_URL` targets and tells us whether the external database holds real records (resolves the open finding).
3. If it holds real records: export and reconcile it into the cutover inventory before anything is deleted. If not: record it as disposable.
4. Create Railway crons (test env first), observe one scheduled run each on synthetic data.
5. At cutover only: remove Vercel `crons`, then disconnect the GitHub integration, then archive the project. Deleting the Vercel project is last and irreversible; the Worker stays until the gates in CUTOVER.md pass.

## 3. Backup and scheduler changes
* Live `live-db-backup` runs only on 29 February; move to a daily schedule on approval, then run one restore with `backup/restore-verify.sh` against an isolated server and keep the PASS/FAIL output.
* `backup-watch` on Live must alert on a missing run; verify by a deliberate staleness test on `test` first.
* Evidence so far: restore script and its 4 tests pass locally and in CI; no restore of a real Live dump has been run.
