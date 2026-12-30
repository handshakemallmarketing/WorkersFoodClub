# Hosting transition package (prepared, **nothing executed, nothing authorized**)

Goal: Railway is the only runtime and scheduler; Cloudflare keeps DNS, protection and approved storage; GitHub is the only source.

**Vercel is disconnected by the owner and is not to be reconnected.** It is not an active blocker, a hosting option or a pending decision. What remains of it is recorded once, in `LEGACY_VERCEL.md`, and is not on any gate list.

## 1. What the application depends on, and where it lives now
| Concern | Where it lives now | State |
|---|---|---|
| Runtime | `server/index.mjs` on Railway; deploys only on explicit approval of an exact SHA, never automatic from `main` | `web`/`web-pr185` exist in `test`; Live has no `web` service yet (cutover gate) |
| Routing (rewrites, redirects) | `config/routes.json`, read by `server/index.mjs` (replaces the routing half of the retired `vercel.json`, which was deleted) | done, tested |
| Scheduled jobs | `config/jobs.json` defines `membership-renewal-cron` (`0 6 * * *`) and `offer-intent-purge` (`0 4 * * *`); each has exactly one scheduler owner, a Railway cron service, once approved | defined; nothing scheduled |
| Environment detection | `lib/app-environment.js`; `APP_ENV=production` or `preview` set explicitly on Railway | test sets it; Live sets `production` only at cutover |
| Release controls | `scripts/railway-release-control.mjs` and two manual-dispatch workflows (`RELEASE_CONTROL_RAILWAY.md`); enabling access stays hand-entered by policy | written, tested against a recorded transport, not run |
| Exact-SHA verification | `/api/build-info` and `certify-hosted.mjs` | works on Railway (hosted run 3) |
| Links and callbacks | `PUBLIC_ORIGIN`, set to `https://workersfoodclub.com` at cutover; tests assert no hosting hostname in canonical links | local test only |
| Previews | `web-pr185` on Railway `test` | retained until #185 and #186 merge (owner decision) |

## 2. Backup and scheduler changes (each separately approved)
* Live `live-db-backup` runs only on 29 February; move to a daily schedule on approval, then run one restore with `backup/restore-verify.sh` against an isolated server and keep the PASS/FAIL output.
* `backup-watch` on Live must alert on a missing run; verify by a deliberate staleness test on `test` first.
* Evidence so far: restore script and its tests pass locally and in CI; no restore of a real Live dump has been run.
* Jobs and backups steps, with rollback, are in `OPERATIONAL_GAPS.md` ("Transition").

## 3. Cutover is separate
DNS, the Worker retirement, the Live `web` service and real authentication are gated in `CUTOVER.md`; none of them depends on any Vercel action.
