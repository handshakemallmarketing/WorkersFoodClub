# Hosted certification evidence (Railway `test` environment)

Sanitized record of the controlled hosted certification exercise authorized under WFC-184-FC. No credential value appears here: the runner
received `SITE_PASSWORD`, `DATABASE_URL` and `PREVIEW_API_AUTH_SECRET` only as Railway reference variables (`${{web.*}}`), and the
report is scrubbed of them before it is printed.

## Execution

| Item | Value |
|---|---|
| Runner | temporary Railway service `cert-runner` (`77484588-0124-4f30-8994-f5405565ec02`) in the existing project `workersfoodclub` (`985c07e4-05ae-4f4d-80cb-3f5d58f2ff97`), environment `test` (`ba7d32c1-670f-44a1-89f6-42a1b0eb6c7a`) |
| Runner properties | Dockerfile `ops/certify-runner/Dockerfile` (official Playwright 1.63.0 image: Node.js, Chromium); no public domain, no TCP proxy, no volume; restart policy NEVER; no cron; `RUNNER_MODE=certify` was set only for the runs and the entrypoint does nothing in any other mode |
| Execution location (observed by the script) | `railway-hosted-container (replica/deployment variables present)`, service id equal to the runner's own |
| Runner source | `4e419a76efdeb78a5511ffcf1f2f2f5c0927c707` (differs from the candidate in `scripts/certify-hosted.mjs`, `ops/` and tests only; no application runtime file) |
| Candidate under test | `web` service `bfbb43cb-c634-4145-b1a6-22a12e9af2c8`, deployment `c3e27a72-d4f4-4b72-9433-541c8ad4d491`, commit `37853561c62103b010e789ed062a8c9f6bd428ae`, `APP_URL=https://web-test-85b0bc18.up.railway.app` |
| Cost | one small container for roughly a minute per run plus three image builds; no volume, no database, no public egress service. Not material; no approval gate applied |

## Run history (all against the same web deployment `c3e27a72`)

| Run | Runner deployment | Result | Cause |
|---|---|---|---|
| 1 | `00581bad` | FAILED | the child-process environment dropped `PLAYWRIGHT_BROWSERS_PATH`, so Chromium was not found. Isolation (10/10), release verifier (exit 0) and cleanup (0 remaining) passed. Runner defect, fixed in `ba1568a4` |
| 2 | `8166fca4` | FAILED | release verifier exit 0, **remote browser suite exit 0**, isolation passed, cleanup passed. Two certifier expectations were wrong (J16 forgot the one account the signed-in canonical member legitimately creates; J25 counted the new member-bound session as legacy). Certifier-only fix in `4e419a76`, covered by a rehearsal test that now reproduces the bridging |
| 3 | `e855422c` | **HOSTED VERIFIED** | release verifier exit 0; remote browser suite exit 0; every database-effect check passed; cleanup `remaining: 0`, `nonSyntheticRowsUnchanged: true` |

## Isolation evidence (run 3; identical in runs 1 and 2)

All of these checks passed, from inside the Railway test environment:

- target environment is not Live; local `RAILWAY_ENVIRONMENT_ID` and `RAILWAY_PROJECT_ID` equal the test constants (absent would fail)
- the hosted service reports environment `preview`, project `985c07e4-…`, environment `ba7d32c1-…` (never `ab38df72-…`), commit `37853561…`, service `bfbb43cb-…`
- the runner reaches the database by the private host `postgres.railway.internal` and the hosted service reports the same host
- database identity hash (sha256 of system_identifier and database name) equal on both sides: `5d398508dd5edd86267c2ae3381398d9fb2aaa9ab982fc345c93ce4876e799be`
- liveness nonce: the runner held a PostgreSQL advisory lock named by a fresh random nonce and the hosted service observed it held (`nonceHeld: true`), which a clone, restore or replica cannot
- the site-password gate was exercised through the real form (a wrong password stayed blocked); the hosted service reported `preview`, so production application access paths were not in use

## Release verifier

Exit code 0 against the candidate (build identity equals the expected commit, environment `preview`, gate enforced).

## Remote browser journeys (run 3, Chromium inside Railway, against the hosted site)

Every line below printed `ok`:

| Journey | Hosted check |
|---|---|
| gate | private site gate blocks the club pages; a wrong password does not open the gate; the real password form opens it |
| build identity | environment is preview, not production; the running commit is the expected commit |
| entry | `/join` is the enrollment journey; club signup answers 410 and points to `/join` |
| J05 | a canonical synthetic member signs in; club session with no or unknown token is refused; forged session cookie is not an account; no account page without a member session; a synthetic member session opens the club account page; session cookie is HttpOnly, SameSite=Lax, Secure |
| J01/J07 | anonymous and member-less callers get no review page and cannot confirm; a member session cannot confirm, not even its own link |
| J08 | a catalog-only employee cannot review or confirm; catalog administration opens for the catalog scope; account-security, audit and announcement areas stay closed to catalog authority; catalog authority cannot disable accounts |
| J09 | a broadcast-only employee cannot confirm |
| J10 | a support-authorized employee opens the review page (emails masked) |
| J22 | an expired employee credential cannot enter or confirm |
| J26 | a forged employee cookie is refused |
| J27 | a cross-origin confirmation is refused with a valid review session attached |
| employee entry | entry without credentials is refused; a member token is not employee authentication; employee entry works without any membership; employee cookie is HttpOnly, SameSite=Lax; the employee cookie carries no member features; an ordinary member cannot reach club administration |
| J06 | the unlinked migrated account is listed as PROPOSED, awaiting review |
| J11 | the eligible proposal is confirmed; the reviewer confirms by clicking the real review button (CSP nonce script runs) |
| J17, J18, J19, J20 | quarantined (NOT_REVIEWABLE), unverified (CONTACT_NOT_VERIFIED), ineligible (MEMBERSHIP_NOT_ELIGIBLE) and conflict (MEMBERSHIP_ALREADY_LINKED) confirmations are refused |
| J21 | an identical replay is idempotent; simultaneous confirmations produce one effect |
| J25 | the old password-era session no longer identifies the confirmed account |
| J15 | the confirmed member opens the club on the original account |
| J23 | a revoked member session cannot open the club |
| J29 | employee logout ends the review session (and the administration session) |

Database effects checked by the orchestrator in the same run, all passed: J11 (both confirmations stored), J12 (original account id preserved), J13 (canonical member number unchanged), J14 (votes, login history and notes kept), J16 (no duplicate membership or account), J21 (exactly one audit event for the replayed confirmation), J28 (audit and review attribution is the reviewing employee), J17-J20 (four refused proposals stayed unconfirmed), J25 (no legacy session remains), J24 (employee authority created no grant or membership).

Limits stated plainly: employee authentication is the **preview** token mechanism (not a production identity provider, which stays in the cutover register), and mid-session revocation of a member session is proven by the local browser run, not hosted.

## Synthetic cleanup (J30)

Label `synthetic-8bbbb1e31c`. After the run the orchestrator revoked the synthetic member sessions, deleted every labelled row (accounts, crosswalk rows, votes, login events, club sessions, employee access rows, items, **confirmation audit rows**, memberships, participants, applications, member sessions) and re-counted: `remaining: 0`. It also compared row counts of everything outside the label before and after: `nonSyntheticRowsUnchanged: true`. A pre-existing check covers the same for runs 1 and 2.


## PR #185 (backoffice foundation): hosted run, 2026-12-27

Authorized by the owner ("Approve the hosted certification run for PR 185"). Existing certifier reused; no second certifier.

| Item | Value |
|---|---|
| Candidate | temporary service `web-pr185` (`73da2c5f-c983-4239-aa41-077bf37ef127`), `test` environment, pinned to `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b` (PR head at run time), deployment `fa7cfa53`; variables by reference to `web`, `PUBLIC_ORIGIN` its own domain |
| Runner | temporary `cert-runner-pr185` (`459e0ef0-cfd2-4ea7-afd2-0f9b8dca6a6d`), same source commit, deployment `30d335eb`, restart NEVER, no domain; **deleted after the run** |
| Result | **HOSTED VERIFIED (preview authentication; not a production identity provider)**, one run, no failures |
| Isolation | all checks passed: not Live, test environment, same database identity hash `5d398508...e799be`, private host `postgres.railway.internal`, liveness nonce held, commit equals `e90b4c44` |
| Release verifier / remote browser suite | exit 0 / exit 0; includes 9 new backoffice checks (401 without credential, member token refused, catalog authority sees things only and is denied people, support authority sees people and is denied things, POST refused 405, people list carries no contact or credential data) plus all earlier journeys |
| Cleanup | `remaining: 0`, `nonSyntheticRowsUnchanged: true` |

Not changed: Railway service `web` (still `4feef567`, `bcb8b4cb`), Live environment, Cloudflare, DNS, Vercel.

Limits: preview-token authentication stands in for the employee identity provider, so the production OIDC path for `/api/backoffice` is still unexercised. The browser UI page itself was driven in Chromium locally only; hosted checks hit the API. `web-pr185` remains running (shares the test database) until the owner says to remove it. This run exercised commit `e90b4c44`; later commits to the PR (docs only) are not re-certified.


## Request: hosted run 2 for the corrected backoffice (NOT YET APPROVED, nothing done)

Why: the authority and read-model fixes changed runtime files after the run at `e90b4c44`, so the hosted result above does not cover them.

| Item | Proposal |
|---|---|
| Candidate | Re-pin the existing temporary service `web-pr185` (`73da2c5f-c983-4239-aa41-077bf37ef127`, test environment) to the final head of PR #185 by a staged source change with the exact commit, then accept it. `web` stays on `4feef567`. Live, Cloudflare, DNS and Vercel are untouched. |
| Baseline | Current `web-pr185` deployment `fa7cfa53` (`e90b4c44`). Its read-only snapshot (counts and content digests: memberships with member numbers, grants, bindings, employee sessions, club tables) is taken by the certifier before seeding. |
| Run | One temporary `cert-runner-pr185` service from the existing `ops/certify-runner`, `RUNNER_MODE=certify`, restart never, no domain. It proves isolation (project, environment, commit, database identity hash, private host, liveness nonce), seeds run-labelled synthetic identities, runs the release verifier and the remote browser suite including the backoffice checks, cleans up, and compares the before and after snapshots. |
| Rollback | Redeploy `fa7cfa53` on `web-pr185`. |
| Post-rollback functional check | Run the release verifier and the backoffice API checks once against the rolled-back deployment (expecting the older behaviour: for example a future-dated grant labelled ACTIVE). This is the functional rollback scenario that G17 still lacks for `web`; `web` itself is not rolled back. |
| Cleanup | Delete the runner, then (on the owner's word) delete `web-pr185`. |
| Writes | Synthetic rows in the **test** database only, all carrying the run label, removed by the run; no production data. |
| Limits | Preview tokens stand in for the identity provider; the production OIDC path remains unexercised; the UI page is driven in Chromium inside the runner only if the existing remote suite covers it (it covers API checks). |

Certifier review for this request: backoffice tokens are stateless, 15-minute, in-memory and scrubbed from logs, so they create no database rows and nothing to revoke; fixtures carry the `synthetic-<10 hex>` label and are deleted by label, including a partial seed; the `finally` block always runs cleanup and fails the run on `remaining != 0`; the snapshot previously compared row counts only and now also compares content digests of canonical rows, so a read-only journey that altered a member number, a grant or a binding fails the run. If the runner process is killed before `finally`, labelled rows (including a member session until its expiry) remain and can be removed by running the same label-based cleanup.

## Hosted certification request 3 (synthetic UI, not approved, nothing deployed)
Purpose: prove the integrated public experience (homepage, `/signin`, `/app`, redirects, shared header, member -> club session, employee entry) on a hosted URL. It adds nothing to production.

* **Candidate SHA**: the exact head of the `feat/integrated-public-experience` PR at approval time, pinned by `EXPECTED_COMMIT_SHA` and read back from `/api/build-info`. If the head moves, the approval lapses.
* **Baseline**: `web-pr185` deployment `fa7cfa53` at `e90b4c44` (record SHA, variables by name, and service config before any change; digest with `scripts/certify-hosted.mjs snapshot`).
* **Isolation checks before any write**: target host is `*.up.railway.app` of project `985c07e4`, environment `test` (`ba7d32c1`), never Live; `APP_ENV=preview`; `/api/db-health?probe=isolation-evidence` reports the test database fingerprint, not Live's; Postgres service id equals the test `Postgres`; refuses `workersfoodclub.com` hosts; auth is preview-token only, no production OIDC; `MAIL_MODE=log`, sandbox payments; no Resend key present.
* **Run**: `tests/e2e/club-browser.mjs` against the pinned URL with synthetic credentials passed by environment variable (never printed). 61 checks passed locally on this head, including 5 new public-experience checks.
* **Cleanup safeguards**: all rows created carry a run prefix; the certifier deletes by that prefix and then re-takes `snapshot`, which must equal the baseline digests (members, grants, bindings, employee sessions). Failure to match stops the run and is reported, not hidden.
* **Rollback and post-rollback check**: redeploy `fa7cfa53`, confirm `/api/build-info` returns `e90b4c44`, re-run the 10 backoffice browser checks.
* **`web-pr185` retention**: kept running until this run (or its refusal) is finished; then cleanup = delete the service and its domain only; shared test database untouched.
* **Not covered even if it passes**: production OIDC, real email or payments, Live data, DNS, R2.

### Result of hosted certification request 3 (executed 2026-12-28 under the owner's approval for head `20a04e4e`)
Hosted evidence only; preview authentication, so the production OIDC path was not exercised. Local and CI evidence are recorded separately above.

| Step | Outcome |
|---|---|
| Baseline | `web-pr185`, test environment, pinned `e90b4c44` on `feat/backoffice-foundation`, deployment `fa7cfa53`; no staged changes; 21 variable names recorded (values never read) |
| Candidate deploy | `web-pr185` pinned to `20a04e4e8ae8c0ba82c4bcc8dabb4db7e4a31e05` (deployment `7e31b1da`, SUCCESS). Only the source pin changed |
| Runner | temporary `cert-runner-pr186` (`ops/certify-runner`, `RUNNER_MODE=certify`, restart NEVER, no domain). Secrets passed only as `${{web-pr185.*}}` references |
| Isolation (all passed before any write) | project `985c07e4`, environment `ba7d32c1` (test, not Live), service `73da2c5f`, `environment: preview`, hosted commit equals `20a04e4e`, database host `postgres.railway.internal`, database identity hash equal on both sides, liveness nonce held |
| Run on `20a04e4e` | **HOSTED VERIFIED (preview authentication)**: release verifier exit 0, remote browser suite exit 0 (includes the 5 new public-experience checks, mobile width check and the legacy-redirect checks), every database-effect check passed |
| Cleanup | `remaining: 0`, `nonSyntheticRowsUnchanged: true` |
| Rollback | `web-pr185` pinned back to `e90b4c44`; source config and variable names equal the baseline |
| **Finding: pin not honoured** | After the staged rollback the deployment ran `9a4f2d1`, the tip of the branch, not the pinned `e90b4c44`. The runner refused (`hosted commit is the expected commit`) before writing anything. A one-off `redeploy` with `commitSha=e90b4c44` fixed it. A staged source change that also switches branch should not be trusted without reading the running commit back |
| Post-rollback check | runner re-run at `e90b4c44` against the redeployed service: hosted commit `e90b4c44`, release verifier 0, browser suite 0 (backoffice checks), **HOSTED VERIFIED**, `remaining: 0`, `nonSyntheticRowsUnchanged: true` |
| Cleanup of tooling | `cert-runner-pr186` deleted and absent from the project service list. `web-pr185` kept running at `e90b4c44` for the owner's cleanup decision |

Not covered: production OIDC, real email or payments, Live data, DNS, R2. Nothing outside the `test` environment was touched.

### `web-pr185` retention decision (owner, 2026-12-28)
* Retained temporarily, configuration unchanged (pinned `e90b4c44`, deployment `69c85703`, domain `web-pr185-test.up.railway.app`). Retention authorizes no deployment and no test run.
* Next use: only a separately approved, exact-SHA hosted certification run.
* Removal, after #185 and #186 are merged and the designated Railway test service is verified on the integrated release: delete `web-pr185` and its temporary domain only. The shared test database (`Postgres`) and the original `web` service are preserved.


## Hosted certification request 4 (NOT APPROVED; nothing deployed, nothing written)

Why: request 3 covered `20a04e4e` only. The member session lifecycle, the logout failure path, public content, Railway-native routing and jobs, release controls and the privacy-state switch changed afterwards. One run must cover the final head of PR #186.

**Candidate.** The last code change is `b5c0de74` (logout fails closed; exact-head CI green: `conformance` x2, `falsify`, `enrollment-contract`). Documentation-only commits may follow it; the approval message names the final PR head, which is the SHA to deploy and the only SHA the run accepts. If the head moves again, the approval lapses.

Read-only check just before this request (no change made): `web-pr185` runs deployment `69c85703` at `e90b4c44`, status SUCCESS, domain `web-pr185-test.up.railway.app`; the earlier deployments are REMOVED.

| Step | Detail |
|---|---|
| 1. Baseline | Record SHA, variable names and service configuration of `web-pr185`; take the certifier `snapshot` of the test database (counts, digests). |
| 2. Re-pin | On approval only: a staged source change on `web-pr185` naming the exact commit, then accept. Read back the running commit from the deployment and from `/api/build-info`; a branch tip may be deployed instead of the named commit, so the read-back decides. |
| 3. **Stop gate before any synthetic write** | The run refuses to seed unless `/api/build-info` equals the approved SHA, project `985c07e4`, environment `test` (`ba7d32c1`), `APP_ENV=preview`, and the database identity hash and private host are the test database's. Any mismatch: nothing is written, roll back to the baseline. |
| 4. Fixtures | Run-labelled `synthetic-<10 hex>` rows: the migrated accounts and six phone-verifiable members `sj1`..`sj6`. |
| 5. Journeys | `verify-railway-release.mjs`; `club-browser.mjs` remote subset; `member-session-browser.mjs` in hosted mode; backoffice UI and permission views from the remote suite. |
| 6. **Logout failure and retry (new)** | In the session journey, member `sj2`: (a) a trigger scoped to that one synthetic `member_session` row makes revocation fail; `POST /api/logout` must answer 503 `LOGOUT_NOT_COMPLETED`, the member session stays ACTIVE and the club cookie stays; the trigger is dropped and the retry returns 200 with the session REVOKED and no club session left. (b) A trigger scoped to that member's club session row makes the delete fail after revocation; the answer is 503, the session is REVOKED, the club row remains; after the trigger is dropped the retry returns 200 and a further retry is harmless. This writes DDL (a trigger and a function) to the test database. Both triggers match only the synthetic row, are dropped immediately and again in the journey's `finally`, and `cleanupRun` drops them before deleting anything. Employee separation for these cases is covered by the local regression tests; hosted employee entry is not part of this journey. |
| 7. Cleanup | Delete by run label; drop the helper function; the post-run snapshot must equal the baseline digests; `remaining` must be 0. Delete the temporary runner. |
| 8. Rollback | Redeploy the baseline deployment (`e90b4c44`) on `web-pr185`; confirm `/api/build-info`; re-run the release verifier and the backoffice checks against it. |
| Runner | One temporary `cert-runner-pr185` from `ops/certify-runner`, restart never, no domain; needs the pre-installed Chromium. |
| Writes | Synthetic rows and the temporary triggers in the **test** database only. Nothing in Live, Cloudflare or DNS. `web` and the shared database are untouched apart from those rows. |
| Digests | The report lists the approved SHA, baseline and final snapshot digests, per-child exit codes, trigger removal and the cleanup count. |
| Limits | Preview authentication stands in for the identity provider. Production OIDC, real email, payments and R2 are not exercised. Privacy wording is shown in today's state (`PRIVACY_STATE` unset). |
| After | `web-pr185` stays until #185 and #186 are merged and the test service is verified on the integrated release; then only `web-pr185` and its domain are removed. |

Approval needed from the owner: the final head SHA; permission to re-pin `web-pr185`; permission to create the temporary runner and to run the scoped test-database triggers.
