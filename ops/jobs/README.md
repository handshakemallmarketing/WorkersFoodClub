# Railway cron services for the two scheduled jobs (prepared; no service exists, nothing is scheduled)

One Railway service per job, built from this repository, with **Config-as-code file path** set to the file below. Each file's schedule must equal `config/jobs.json` (a test enforces it).

| Service | Config file | Start command | Schedule (UTC) |
|---|---|---|---|
| `renewal-job` | `/ops/jobs/renewal.railway.json` | `node scripts/run-renewal-cron.mjs` | `0 6 * * *` |
| `purge-job` | `/ops/jobs/purge.railway.json` | `node scripts/run-offer-intent-purge.mjs` | `0 4 * * *` |

Variables, by reference, in `test` first: `APP_URL` (https address of the `web` service), `CRON_SECRET` (`${{web.CRON_SECRET}}`), and the enable flag `RENEWAL_CRON_ENABLED=true` / `OFFER_INTENT_PURGE_ENABLED=true`. Without the flag a run logs "switched off" and exits 0.

Properties, each covered by tests: one scheduler owner per job; bearer authentication over https only; no redirects followed; logs carry counts only, never member or invoice ids; a non-2xx answer or a network error exits non-zero so Railway shows the run as failed (failure reporting); the handlers are safe under concurrent or repeated runs (`cron-concurrent-execution.test.mjs`); no public domain, restart policy NEVER.

Synthetic execution and cleanup: in `test`, trigger once, read the count-only log line, and check the test database for the expected rows. Cleanup is the existing synthetic-label cleanup of the hosted certifier. Live activation, Live `CRON_SECRET` and backup rescheduling are separate approvals.
