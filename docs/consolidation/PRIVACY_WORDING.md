# Privacy wording: each deployment describes its own processing

The "Services we use" paragraph is computed from the deployment's own configuration when the application starts. It never describes another deployment and never describes a plan as fact. Tests: `tests/node/privacy-state.test.mjs`.

| Fact | Said when |
|---|---|
| "The site and its database run on Railway, which hosts the code and stores our data." | `RAILWAY_ENVIRONMENT_ID` is set (Railway sets it). This is true of every Railway deployment, test or production, whether or not the domain has moved. |
| "…run on the server that operates this deployment." | Not on Railway (local or another host). No provider is named. |
| Photos: "Item photos are stored in Cloudflare R2 object storage / a Railway storage bucket / an S3-compatible object storage bucket." or "This deployment stores no item photos (no image storage is configured)." | From `S3_BUCKET` and the host of `S3_ENDPOINT` (`*.r2.cloudflarestorage.com`, `*.railway.app`, anything else is named only as S3-compatible). R2 also makes Cloudflare a named provider. The host is never assumed to store photos. |
| "Cloudflare Turnstile runs the spam check on the sign-up and forgot-password forms; it checks the browser and may process your network address." | `TURNSTILE_SITEKEY` is configured, or cutover. |
| "Cloudflare provides our domain name service and traffic protection and sends our emails." | Only when `PRIVACY_STATE=cutover` (exact value), set in the approved cutover change once the domain is behind Cloudflare and email goes through it. |
| "<Railway and/or Cloudflare> may process data outside Ghana." | Names exactly the providers mentioned above. |

## The rest of the page, as the code behaves (reconciled in review of PR 186)

| Statement | What the code does |
|---|---|
| Cookies: `session`, `vid` (one year), `emp_session` (staff only, a separate cookie members and visitors never receive), and `wfc_site_gate` on a test copy (only when `SITE_PASSWORD` is set) | `worker-app/worker.mjs`, `worker-app/employee-access.mjs` (`emp_session`), `server/site-gate.mjs` (`wfc_site_gate`). The member sign-in token is held in page memory and is not a cookie. |
| Audit log records the administrator's employee identifier, not their email address | An employee actor is recorded as `employee:<actor id>` (`employee-access.mjs`); `is_admin` from the old club is not imported as authority. |
| Audit entries older than one year are deleted when the next administrator action is recorded | The delete runs inside the audit write. There is no scheduled purge, so an idle club keeps old rows until the next action. |
| Sign-in records older than 90 days are deleted the next time anyone signs in successfully, or with the account | The delete runs after a successful sign-in. No schedule is involved. |
| Sessions expire; expired sessions are removed when a new session starts | `startSession`. |

The scheduled jobs in `config/jobs.json` (renewal, offer-intent purge) are not scheduled until separately approved; no retention statement on this page depends on them.

Not changed here: the Cloudflare Worker's own privacy page (production today), the `Last updated` date of that page, or any operator or legal review. The page date on this code moved to 28 December 2026 because its text changed.

So a Railway test deployment says its code and database run on Railway, mentions Turnstile only if it uses it, and makes no domain or email claim. Production today is the Cloudflare Worker, which has its own page; this code does not describe it.

Open before cutover: operator and legal review of the text; who sends email after cutover; the Railway region for stored data; photo storage; the retention periods quoted on the page. The "Last updated" date changes the day the cutover wording goes live.

Cutover gate (also in `CUTOVER.md`): set `PRIVACY_STATE=cutover` in the same approved change as the domain move, after that review, and verify `/privacy` on the live domain.
