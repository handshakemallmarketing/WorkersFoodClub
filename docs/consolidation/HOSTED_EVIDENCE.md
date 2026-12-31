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


## Hosted certification request 4: result (STOPPED BEFORE ANY SYNTHETIC WRITE; run NOT completed)

Authorized by the owner for exact SHA `fe82f2c9cc55b28af386489f6202c75c1c1496a2`, with "stop before writes if any identity, isolation or SHA check fails" and "any code change requires renewed candidate approval". Evidence, kept separate from earlier runs:

| Step | Outcome |
|---|---|
| Head check | `feat/integrated-public-experience` was `fe82f2c9...` (unchanged). |
| Baseline | `web-pr185` (`73da2c5f`), test environment `ba7d32c1`, source `feat/backoffice-foundation` pinned `e90b4c44`, deployment `69c85703` SUCCESS, no staged changes, 21 variable names (values never read). |
| Candidate deploy | One-off `redeploy` with `commitSha=fe82f2c9...` (the staged-pin path that deployed the branch tip in run 3 was not used). Deployment `333132db` SUCCESS; its `meta.commitHash` read back as `fe82f2c9cc55b28af386489f6202c75c1c1496a2`. Service source configuration was not changed. |
| Runner | **Not created.** Before creating it, the runner image was reconstructed from the COPY lines of `ops/certify-runner/Dockerfile` and loaded. **Finding:** the image lacks `scripts/failure-injection.mjs` (imported by `certify-hosted.mjs`, so the certifier fails at start with `ERR_MODULE_NOT_FOUND`) and `tests/e2e/member-session-browser.mjs` (which also statically imported the local test harness, absent from the image). The run could not have completed; it would have failed before writing, but there was nothing to certify. |
| Synthetic writes, failure-injection DDL | **None.** No trigger or function was installed, no row written. |
| Rollback | One-off `redeploy` with `commitSha=e90b4c44...`; deployment `4fd3079f` SUCCESS, read back `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b`. Source configuration, domain and the 21 variable names equal the baseline; no staged changes. A functional post-rollback run was not performed (no runner exists to run it); the evidence for that remains run 3. |
| Resources | No runner service was created, so none was deleted. Nothing outside `web-pr185` in the test environment was touched. |

Cause and fix: the runner image was never rebuilt for the new certifier imports, and no test loaded the image's file set. Fixed in the next candidate (Dockerfile copies the two files; `member-session-browser.mjs` loads the harness only in local mode; a test builds the image tree from the COPY lines and loads every script a hosted run starts, and fails on the old Dockerfile). A code change lapses the approval, so a new package follows; the result above is evidence about `fe82f2c9`, not about the new head.

## Hosted certification request 8: approval package (APPROVED AND RUN: FAILED, see the result section below)

**Candidate (code):** `1ba7eb6aab67e90cb5184154c82bcd01ade31759` on `feat/integrated-public-experience`. The PR head will be later by documentation-only commits (verify with `git diff 1ba7eb6a <head> --stat`: every path under `docs/`); the hosted run deploys and tests exactly the candidate SHA, and the runner is proven to be built from it (below). Request 7 ran for `c8aea798` and FAILED; its approval is spent. Earlier approvals are spent.

**Why a new run:** the investigation (section above) found a test race and a real defect (a refused or interrupted session-end request was lost). The fix changes `public/member-auth.js`; the member-session suite gained section 13; the certifier gained a runner-commit proof. Request 7's backoffice, release-verifier, remote-browser and database-effects results are for `c8aea798` and do not transfer.

**Same as request 7 (unchanged):** target (project `985c07e4`, test environment `ba7d32c1`, service `web-pr185`, shared test database, never Live), baseline (`e90b4c44`, no staged changes, 21 variable names), isolation proof and execution exclusion before any write, run-labelled synthetic fixtures, scoped self-disarming failure injection (`FAILURE_INJECTION.md`, member `sj2`), cleanup (`remaining: 0`, `injectionObjectsRemaining: 0`, `nonSyntheticRowsUnchanged: true`), the four-suite completeness gate, the hosted backoffice journey (its audit-error check is a **simulated API failure against the hosted UI**), rollback to `e90b4c44` by one-off redeploy with read-back and config equality, runner deleted, `web-pr185` and its domain retained.

**Changed in this package**
1. **Member-session suite: 25 checks hosted (26 local).** New section 13 with four scenarios on fresh members `sj7`..`sj11` (the certifier now seeds `sj1`..`sj11`; the failure-injection membership pattern covers them): slow end (page `pending`, server still ACTIVE inside the delay window, then `done`, REVOKED), refused twice then success (`503, 503, 200`), every attempt refused (page `failed`, exactly four attempts, server still ACTIVE and not reported otherwise, then one explicit retry gives `done`, REVOKED), connection lost then success (`failed, 200`). Each asserts the old tab is blocked at once and that the old credential is used for nothing but its own end request. Sections 12a/12b wait for the page's reported outcome (bounded, explicit failure message with the request log) before reading the database. The closing line is `member-session-browser: all 25 checks passed`; the certifier requires it. In hosted mode the held, refused and aborted requests are browser-side interception, so these are **simulated network conditions against the hosted application**, not server faults.
2. **Runner commit pinned and proven.** Request 7's runner redeployed from the branch tip when it was armed by a variable change. New procedure: (a) create the runner with `connect-service-source commitSha=<candidate>`, idle; read back the idle log line, which now ends `source commit <sha>`, and the deployment's `meta.commitHash`; (b) arm with `set-variables skipDeploys=true` followed by a one-off `redeploy commitSha=<candidate>`, and read back that deployment's `meta.commitHash` before it is trusted; (c) the certifier itself refuses to write unless `RAILWAY_GIT_COMMIT_SHA` of the runner equals `EXPECTED_COMMIT_SHA` (isolation check "this runner was built from the expected commit"; an unknown runner commit is refused in hosted mode). If the runner is not exactly the candidate the run is `BLOCKED` before any write. Source equivalence is therefore not assumed: a runner built from a docs-only descendant is refused, not excused.
3. **Functional rollback verification restored.** After rollback the runner is re-pointed at `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b` (`connect-service-source commitSha`, `EXPECTED_COMMIT_SHA` set to it, one-off `redeploy commitSha`, runner commit read back) and run with the baseline's own certifier (`scripts/certify-hosted.mjs` and `ops/certify-runner` exist at `e90b4c44`; the check was used in requests 3, 5 and 6). The candidate's certifier is not used for this step, because it requires suites the baseline does not contain. Pass criteria: the baseline certifier's verdict is `HOSTED VERIFIED` at `e90b4c44` (release verifier 0, remote browser 0, database effects pass), `remaining: 0`, `nonSyntheticRowsUnchanged: true`. The candidate adds no database migration (`git diff e90b4c44 1ba7eb6a` has no migration or schema file), so the baseline tooling runs against the same schema. Deployment success and SHA read-back alone do not close the rollback; if this functional run does not pass, the rollback is reported as unverified.

**Steps and stop conditions:** head check; re-pin by one-off redeploy with read-back of `meta.commitHash` and `/api/build-info`; runner idle at the candidate (commit read back), then armed by one-off redeploy (commit read back); isolation and exclusion before any write; report read (all four suites with expected and completed counts: remote-browser as before, member-session 25, backoffice 8, release verifier ok); cleanup verified; rollback; baseline runner functional run; runner deleted; service list equals the original. On any failure: stop testing, clean up (the certifier's `finally`, or the `RUNNER_MODE=cleanup` service with the exact label), restore the baseline, report as found. No test is weakened.

**Not covered:** production or production-mode configuration, a real identity provider, production backup/restore, the Railway-side network or runner platform beyond what is read back, independent review. No merge, production deploy, DNS, real authentication, payments, messages or schedules; Live untouched.

**Approval requested (one decision, not yet given):** run the above for the exact candidate SHA `1ba7eb6aab67e90cb5184154c82bcd01ade31759`. Any further code change lapses the approval.

## Investigation of the request 7 member-session failure (local, controlled latency; no hosted execution)

Local evidence only. The question: was section 12b a test race, or was server-side revocation actually failing?

**Method.** The old client (`c8aea798`) against the real server on a scratch database, two tabs of one browser profile (the second tab signs in as another member), with `POST /api/club-session-end` delayed, refused (503) or aborted at the network, and the old member session's state read from the database right after the page reported the identity change and again at +1 s and +10 s.

| Case (old client) | End request | Old session after the flag, +1 s, +10 s | Reading |
|---|---|---|---|
| slow (2.5 s) | started 7 ms before the flag, answered 200 at 3.3 s | ACTIVE, ACTIVE, REVOKED | **scheduling delay.** An immediate read sees ACTIVE; this is exactly what section 12b did hosted |
| refused (503) | one request, 503 | ACTIVE, ACTIVE, ACTIVE | **real defect.** The failure was swallowed, never retried, and the session stayed ACTIVE until expiry with nothing on the page |
| interrupted (connection lost) | one request, failed | ACTIVE, ACTIVE, ACTIVE | **real defect**, same cause |

**Conclusion.** Both were true. The hosted failure is explained by the delay case (the hosted network is slower than the local one; the database read happened before the request completed), so the immediate read was a test race. The refused and interrupted cases show a genuine product defect that the old test could not have caught: a failed end was lost. Whether the hosted end request failed or was merely slow was not captured in request 7 and cannot be known now; the fix covers both.

**Fix and contract.** See `SESSION_TRANSITIONS.md`, "Ending the old session (contract)". In short: the old tab is blocked at once whatever the server is doing; the end is retried with a bound; its outcome is on the page (`pending`, `retrying`, `done`, `failed`); a final failure is shown, never reported as done, and one explicit retry remains; the old credential is attached to nothing but the end request. The tests wait for that reported outcome (a bounded wait with an explicit failure message that includes the request log), then assert the request statuses and the final database state. They do not sleep and they do not accept ACTIVE as a final state.

**Regression evidence.** `member-session-browser` section 13 (four scenarios) and the changed sections 12a/12b; a client without retries fails 13b explicitly; the old client fails the sections for lack of any outcome.

## Hosted certification request 7: result (APPROVED AND RUN FOR `c8aea798573fa28bbe8db40eeafcb1867840baf1`: **FAILED**; cleanup and rollback verified)

Hosted evidence only (preview authentication; not a production identity provider). Documentation head `a47fe8117997002ec6b5a7d6524b73fcb8ce018a` is recorded as the documentation head, not the hosted-tested SHA (`git diff c8aea798 a47fe811` is three files under `docs/`).

| Item | Result |
|---|---|
| Head check, baseline | `c8aea798` is an ancestor of the PR head; `web-pr185` on `e90b4c44`, no staged changes, 21 variable names, 10 services in the project |
| Re-pin | one-off redeploy `69f73f41`, SUCCESS; `meta.commitHash` read back `c8aea798573fa28bbe8db40eeafcb1867840baf1`; the certifier's own isolation proof read the same commit from the running application |
| Runner | `cert-runner-pr185` (`d68835a1`), Dockerfile `ops/certify-runner/Dockerfile`, restart NEVER, no domain, secrets only as `${{web-pr185.*}}` references. First started without `RUNNER_MODE`: log "cert-runner is idle ... nothing was written" (the image loads, including the new script). **Deviation:** arming the runner by a variable change redeployed it from the branch tip `a47fe811` instead of the pinned `c8aea798` (the known behaviour that a source pin can be ignored by a redeploy). The two commits differ only under `docs/`, so the certifier code that ran is identical; the application under test was pinned correctly |
| Isolation (before any write) | all passed: not Live, test environment `ba7d32c1`, project `985c07e4`, `environment: preview`, hosted commit `c8aea798`, database identity hash `5d398508...e799be`, private host `postgres.railway.internal`, liveness nonce held, run lock held |
| Run label | `synthetic-1a2845ea46` |
| Release verifier | exit 0, completeness OK |
| Remote browser suite | exit 0, closing line present, completeness OK |
| **Backoffice browser (hosted, new)** | **exit 0, 8 of 8 checks, completeness OK**: no-credential state; real page sign-in; run-labelled person found; person detail; GLOBAL and TARGET:catalog/ scope shown; **simulated API failure against the hosted UI** (browser interception; not a server-side failure); sign-out withdrew the protected content; every backoffice request was a GET |
| **Member-session browser** | **exit 1, 20 of 21 checks completed, completeness FAILED** (the gate worked: the run could not pass). Sections 1 to 11 and section 12a (two tabs with a held bridge response) passed hosted, including logout failure injection with retry. Section 12b (plain two-tab switch) failed at `member-session-browser.mjs:294`: after the earlier tab reported the identity change, the member session of the account it left was still `ACTIVE` where `REVOKED` was expected |
| Database effects (J11-J29) | all passed, including J24 and J29 (the two labelled fixture grants intact) |
| Verdict | **FAILED** |
| Cleanup | `remaining: 0`, `injectionObjectsRemaining: 0`, `nonSyntheticRowsUnchanged: true` |
| Rollback | one-off redeploy `3e28b20b`, SUCCESS, read back `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b`; source configuration, domain, 21 variable names and the 10-service list equal the baseline; no staged changes |
| Post-rollback functional check | **not run as a certifier run**: the current certifier requires the backoffice page and the two-tab suite, which `e90b4c44` does not contain, so it would fail by design. Verified instead: the deployment is SUCCESS at `e90b4c44` with the baseline configuration. A functional run needs a certifier that matches that commit |
| Tooling | `cert-runner-pr185` deleted; no other service touched; `web-pr185` and its domain retained |

**Analysis (superseded by the investigation above, which found both a test race and a real defect).** The failing line asserts the canonical member-session state immediately after the stopped tab sets its `identityChange` flag. In `public/member-auth.js` `identityChanged` sets that flag first and then ends the tab's own member session with a request (`endClubFor`), so the database state becomes `REVOKED` a moment later. The local runs were fast enough to pass; the hosted network latency exposes the order. The most likely cause is a race in the test (a one-shot database read where a bounded wait is needed), but whether the end request ever completed hosted was not captured, so a product defect is not excluded. The next step is to poll the state with a bounded timeout, capture the end request's outcome in the failure message, and reproduce the ordering locally with a delayed response. This needs a code change and therefore a renewed approval; nothing was rerun.

## Hosted certification request 7: approval package (approved and run; result above)

**Candidate (code):** `c8aea798573fa28bbe8db40eeafcb1867840baf1` on `feat/integrated-public-experience`. The PR head will be later by documentation-only commits (verify with `git diff c8aea798 <head> --stat`: every path under `docs/`); the hosted run deploys and tests exactly the candidate SHA. Earlier approvals (`fe82f2c9`, `623d7967`, `c0b28891`) are spent.

**Why a new run:** the review of PR #186 changed session code (`public/member-auth.js`, `worker-app/bridge.mjs`, `worker-app/mount.mjs`) and the privacy page. The HOSTED VERIFIED result of request 6 is for `c0b28891` and does not transfer. The release-control and workflow changes are not exercised by a hosted run (they are tested locally against recorded fakes; their first real use stays a separate approval).

**Same as request 6 (unchanged):** target (project `985c07e4`, test environment `ba7d32c1`, service `web-pr185`, shared test database, never Live), baseline (`e90b4c44`, no staged changes, 21 variable names), isolation proof and execution exclusion, run-labelled synthetic fixtures (`sj1`..`sj6`), scoped self-disarming failure-injection DDL (`FAILURE_INJECTION.md`), cleanup (`remaining: 0`, `injectionObjectsRemaining: 0`, `nonSyntheticRowsUnchanged: true`), rollback to `e90b4c44` by one-off redeploy with read-back and config equality, post-rollback functional run, runner deleted, `web-pr185` and its domain retained.

**Superseded candidate:** `3b8b9d30` was NOT run: the certifier did not exercise the backoffice page, so approval for it was not used. This package replaces it; the approval must name the new SHA.

**New in this run (a hosted backoffice journey and a completeness gate were added; the other tooling is unchanged):**
0. **Backoffice page journey** (`tests/e2e/backoffice-browser.mjs` in hosted mode, a fourth child of the certifier, eight checks): no credential shows a sign-in control and no data; real page sign-in (the preview role button; preview authentication) loads the sections; the run-labelled synthetic person is found through the real read model; person detail opens; **GLOBAL and TARGET:catalog/ scope** are shown beside the two seeded grants; **simulated API failure against the hosted UI** (the browser answers the audit read with 503; this verifies how the page reacts and is NOT evidence of a server-side failure); sign-out withdraws the protected content; every backoffice request from the page was a GET. Fixtures: two run-labelled participants (`<label>-bo-grantor`, `<label>-bo-grantee`) and two run-labelled grants (`<label>-bo-global`, `<label>-bo-scoped`, target `catalog/`); cleanup removes them by label and the grant digest of all other rows must be unchanged (`J24` now excludes exactly these two; new `J29` checks they are intact and unrevoked).
0b. **Completeness gate:** the verdict requires all four suites (release verifier, remote browser, member-session browser: closing line `all 21 checks passed` hosted, backoffice browser: `all 8 checks passed`), each exit 0 AND its closing line; a missing suite, a different count or an unknown suite fails the run. The report carries `completeness` with expected versus completed per suite.
1. Section 11 of the member-session browser suite in the hosted browser, with responses held at the network (a held success is the real server response): 11a account A to B with A's response released after B is established, then A's cookie put back in the jar: the window must stop and explain, never take the cookie back; 11b/11c a stale failure and a stale success, repeated switching with out-of-order releases; 11d sign-out while bridging; 11e delayed failed bridge then retry. Assertions: cookie-backed identity (`/api/me`), `/account` in a second tab, displayed state, reload, canonical `member_session` state. No database writes beyond the sign-ins the suite already makes (members `sj1`, `sj2`, `sj5`, `sj6`; limit of 5 sign-in challenges per member per 15 minutes; the run stays under it).
2. Section 12, two tabs of one browser profile (one active member identity per profile): a held bridge response in the earlier tab while the later tab signs in, then a plain later sign-in; the earlier tab stops, says why and is refused account actions; the cookie-backed identity, `/account`, the displayed state and reload agree with the server. The fixtures used are `sj1`, `sj2`, `sj5`, `sj6` (and sj3/sj4 for the restricted and conflict cases); the suite stays within the 5-challenges-per-member-per-15-minutes limit (member 1: 4, member 2: 5, member 5: 5, member 6: 4).
3. `POST /api/club-session-check` answering `bound`, `other`, `dead` or `absent` (no identifiers, no cookie set).
4. Everything request 6 showed, again: real-UI sign-in, orders and notifications 200, navigation, reload, logout, revocation, expiry, restricted membership, conflict case, failed bridge and retry, and the two failure-injection tests.

**Steps, stop conditions, not covered:** as request 6 (head check; re-pin and read back `meta.commitHash` and `/api/build-info`; runner idle then armed; isolation and exclusion before any write; cleanup verified; rollback; delete runner). Stop on any isolation, SHA or authorization mismatch; report failed assertions as they are; no test is weakened. This is preview-authentication evidence only and says nothing about a production identity provider. No merge, production deploy, DNS, real authentication, payments, messages or schedules.

**Approval requested (one decision, not yet given):** run the above for the exact candidate SHA `c8aea798573fa28bbe8db40eeafcb1867840baf1`.

## Hosted certification request 6: result (APPROVED AND RUN FOR `c0b2889137db46c24a35ebde50ab8ba0632d2f56`: **HOSTED VERIFIED**, preview authentication)

Hosted evidence only (preview authentication, not a production identity provider). No code was changed under the approval.

| Item | Result |
|---|---|
| Candidate identity | `c0b28891...` exists on `feat/integrated-public-experience`; PR head `d2b42f1a` differs only in four `docs/` files |
| Baseline | `web-pr185` on `e90b4c44`, no staged changes, 21 variable names |
| Re-pin | one-off redeploy `920c12a9`, SUCCESS, `meta.commitHash` = `c0b2889137db46c24a35ebde50ab8ba0632d2f56`; report `execution.commit` and the hosted-commit check agree |
| Runner | `cert-runner-pr185` (`aa7fbfb1`), started idle ("cert-runner is idle ... nothing was written": image loads), then armed |
| Isolation (before any write) | all passed: not Live, test environment `ba7d32c1`, project `985c07e4`, `environment: preview`, hosted commit = candidate, same database identity hash `5d398508...e799be`, private host `postgres.railway.internal`, liveness nonce and run lock held |
| Release verifier | exit 0 |
| Remote browser suite | exit 0 |
| Member-session browser (real UI sign-in) | exit 0: sign-in opens the club session; orders and notifications accepted and the session stays open; an endpoint-level 401 neither ends the session nor lets the request through; no employee authority for a member; account, announcements, events; navigation and reload; sign-out; account switch; **logout failure injection (explicit error, state kept, retry completes) and partial completion recovery: executed hosted for the first time and passed**; double-click; revocation seen by a member endpoint; expiry; conflict case; restricted membership; failed bridge and retry; member sign-out leaves employee authority alone |
| Database effects (J11-J28) | all passed |
| Verdict | `HOSTED VERIFIED (preview authentication; not a production identity provider)` |
| Cleanup (run `synthetic-c1cb4d1f41`) | `remaining: 0`, `injectionObjectsRemaining: 0`, `nonSyntheticRowsUnchanged: true` |
| Rollback | one-off redeploy `0cb74f12`, SUCCESS, read back `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b`; source configuration (`feat/backoffice-foundation` pinned `e90b4c44`), domain and the 21 variable names equal the baseline; no staged changes |
| Functional post-rollback run (run `synthetic-f805346930`) | HOSTED VERIFIED at `e90b4c44`, release verifier 0, remote browser 0, `remaining: 0`, `nonSyntheticRowsUnchanged: true` |
| Tooling | `cert-runner-pr185` deleted; service list equals the original; no staged changes; `web-pr185` and its domain retained |

Not covered: production or production-mode configuration, a real identity provider, production backup/restore, independent review. Production and DNS untouched; no real authentication, payment or message.

## Hosted certification request 6: approval package (approved and run; result above)

**Candidate (code):** `c0b2889137db46c24a35ebde50ab8ba0632d2f56` on `feat/integrated-public-experience`. The PR head may be later by documentation-only commits (verify with `git diff c0b28891 <head> --stat`: every path under `docs/`); the hosted run deploys and tests exactly the candidate SHA. The approvals for `fe82f2c9` and `623d7967` are spent.

**Why a new run:** request 5 FAILED on one defect (member sign-in through the real UI ended within a second in preview). The fix and its regressions are in the candidate; see `MEMBER_SESSION_AUTH.md`. Everything else about the run is identical to request 5: same target (project `985c07e4`, test environment `ba7d32c1`, service `web-pr185`, shared test database, never Live), same baseline (`e90b4c44`, no staged changes, the 21 variable names), same isolation proof and execution exclusion, same documented fixtures and scoped test-database DDL (`FAILURE_INJECTION.md`), same cleanup, rollback and limits.

**What this run must show that request 5 could not:**
1. The complete member journey in the hosted preview: real-UI sign-in, orders and notifications 200, session stays open, navigation, reload, logout, revocation and expiry, restricted membership, conflict case, failed bridge and retry.
2. The **failure-injection tests, never executed hosted so far** (request 5 stopped before them): logout revocation failure (503 `LOGOUT_NOT_COMPLETED`, session kept, retry completes) and partial completion (revoked, club row kept as retry handle, retry completes). Triggers `wfc_inject_<hex>_revoke_trg` and `_delete_trg` are scoped to one synthetic membership of this run, self-disarm, and must be absent afterwards (`injectionObjectsRemaining: 0`).
3. Release verifier, remote browser suite and database effects as before; cleanup `remaining: 0` and `nonSyntheticRowsUnchanged: true`.

**Steps (unchanged):** head check; one-off redeploy of `web-pr185` to the candidate SHA, read back from `meta.commitHash` and `/api/build-info`; runner created idle (log line "cert-runner is idle" proves the image loads); isolation and execution exclusion proven before arming; armed; report read; cleanup verified; rollback to `e90b4c44` by one-off redeploy with read-back and config/variable-name equality; post-rollback functional run; runner deleted. If isolation, execution exclusion or candidate identity cannot be proven: stop before any write. If cleanup fails: stop testing and report the remaining objects and the recovery action.

**Not covered (stays closed):** production or production-mode configuration, DNS, real authentication, payments, customer messages, schedules, merges. Production-mode credential routing is tested locally only.

**Approval requested (one decision):** run the above for the exact candidate SHA, with the same four items as request 4 (re-pin and verify, idle runner then arm, documented synthetic fixtures and scoped DDL, cleanup and rollback with functional verification). Any further code change needs a renewed approval.

## Hosted certification request 5: result (RAN TO COMPLETION: **FAILED**, one defect; cleanup and rollback verified)

Approved for exact SHA `623d7967de0b0e2a80b0846f26590189f8c3c925`. Hosted evidence only (preview authentication), kept separate from local and CI results.

| Item | Result |
|---|---|
| Head check, baseline | head unchanged; `web-pr185` on `e90b4c44`, no staged changes |
| Re-pin | one-off redeploy `0258d6ba`; read back `623d7967...` (source configuration unchanged) |
| Runner | `cert-runner-pr185` (`bdea701e`), Dockerfile `ops/certify-runner/Dockerfile`, restart NEVER, no domain, secrets by `${{web-pr185.*}}` reference. First started with `RUNNER_MODE` unset: log "cert-runner is idle ... nothing was written" proved the image loads. Then armed |
| Isolation (all passed before any write) | not Live; test environment `ba7d32c1`; project `985c07e4`; `environment: preview`; hosted commit equals `623d7967`; same database identity hash `5d398508...e799be`; private host `postgres.railway.internal`; liveness nonce held; run lock held |
| Release verifier | exit 0 |
| Remote browser suite | exit 0 (public experience, redirects, mobile width, gate, backoffice scoping, employee separation and the J-series checks) |
| Database effects (J11-J28) | all passed |
| `member-session-browser` (member sign-in through the real UI, logout failure and retry) | **exit 1**: `page.waitForFunction` timed out waiting for `data-club-session="ok"` after the first sign-in (line 56). The scoped failure-injection step (3b) was never reached, so **no trigger or function was installed** and the failure-injection path remains hosted-unexercised |
| Verdict | **FAILED** |
| Cleanup | `remaining: 0`, `injectionObjectsRemaining: 0`, `nonSyntheticRowsUnchanged: true` |
| Rollback | one-off redeploy `72f87a99`, read back `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b`; source configuration and 21 variable names equal the baseline; no staged changes |
| Post-rollback functional check | the runner, re-pointed at `e90b4c44` (as in run 3), returned **HOSTED VERIFIED**, release verifier 0, remote browser 0, `remaining: 0`, `nonSyntheticRowsUnchanged: true` |
| Tooling | `cert-runner-pr185` deleted; project service list equals the original |

**Defect found (real, reproduced locally; not a test fault).** In the page's own sign-in the bridge succeeds (`POST /api/club-session` 200), but the page then calls `/api/member-orders` and `/api/member-notifications` with the member-session bearer token and receives **401**; `public/member-auth.js` treats any 401 on those paths as "session ended" and calls `/api/club-session-end`, so the member is signed out within a second. Cause: when `APP_ENV` is not production, `lib/application-auth.js` sends those endpoints to `requirePreviewApiAuth`, which does not accept `wfc_` member-session tokens (only production mode resolves them natively). The local harness never saw it because it has no `PREVIEW_API_AUTH_SECRET`; setting one reproduces the exact timeout locally. Production mode uses the native resolver, so the production path is not shown to be broken, but it has also never been driven through the browser against the real API handlers. Earlier hosted runs (run 3 included) minted tokens directly and did not exercise UI sign-in. Any fix (for example making the preview verifier accept an active native member session for member scopes, or testing the browser journey under production-mode auth on a fenced test deployment) is a code or configuration decision and needs a new candidate and a new approval; the assertion is not to be changed to pass.

## Hosted certification request 5: package (approved and run for `623d7967`; result above)

Identical to request 4 in every respect (target, baseline, isolation proof, execution exclusion, DDL in `FAILURE_INJECTION.md`, acceptance criteria, cleanup, rollback, limits, resources) except:
- **Candidate:** the head of `feat/integrated-public-experience` stated in full in the PR #186 description and in the approval message. The previous approval for `fe82f2c9` is spent and does not carry over.
- **Runner image:** fixed (the Dockerfile copies `scripts/failure-injection.mjs` and `tests/e2e/member-session-browser.mjs`; the member-session suite loads the local harness only in local mode). A test builds the image tree from the Dockerfile COPY lines and loads every script a hosted run starts.
- **New first runner step:** the runner is first started with `RUNNER_MODE` unset. Its entrypoint imports the certifier at start, so the log line "cert-runner is idle" proves the image loads before anything is armed; only then is `RUNNER_MODE=certify` set.
- **Re-pin method:** one-off `redeploy` naming the full SHA (service source configuration unchanged), read back from the deployment's `meta.commitHash` and `/api/build-info`; rollback the same way to `e90b4c44`.

Approval requested (one decision): the same four items as request 4, for the new exact SHA.

## Hosted certification request 4: approval package (approved for `fe82f2c9`; stopped before writes, see the result above; SUPERSEDED by request 5)

**Candidate.** The full 40-character commit SHA is stated in the "Hosted request 4" section of the PR #186 description and in the approval message, because a commit cannot contain its own hash. It is the head of `feat/integrated-public-experience` when this document was committed, and it is the only SHA the run accepts (`EXPECTED_COMMIT_SHA` against `/api/build-info`). Any later commit lapses the approval.

**Target and baseline (read-only checks, nothing changed).** `web-pr185` (`73da2c5f-c983-4239-aa41-077bf37ef127`, project `985c07e4-05ae-4f4d-80cb-3f5d58f2ff97`, test environment `ba7d32c1-670f-44a1-89f6-42a1b0eb6c7a`): source branch `feat/backoffice-foundation`, commit `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b`, deployment `69c85703-ebf3-4ff2-a392-0e3550327c0a` SUCCESS, `canRollback: true`, no staged changes, domain `web-pr185-test.up.railway.app`, 21 variable names (values never read). The two earlier deployments are REMOVED.

| # | Step | Detail and stop condition |
|---|---|---|
| 1 | Baseline record | SHA, variable names and service configuration of `web-pr185`; certifier `snapshot` of the test database. |
| 2 | Re-pin (staged source change, then accept) | Names the exact commit. **Read the running commit back** from the deployment's `meta.commitHash` and `/api/build-info`. Run 3 showed a staged pin can deploy the branch tip instead; if the read-back is not the approved SHA, fix it with a one-off redeploy naming the commit, and if that fails, roll back. |
| 3 | Stop gate before any synthetic write | The runner seeds nothing unless the running SHA equals the approved SHA, project and environment are the test ones, `APP_ENV=preview`, the database identity hash and private host match, and the liveness nonce is held. Any mismatch: nothing is written; go to step 8. |
| 4 | Temporary runner | `cert-runner-pr185`, built from `ops/certify-runner`, `RUNNER_MODE=certify`, restart NEVER, no domain, secrets only as `${{web-pr185.*}}` references. |
| 5 | Fixtures and journeys | Run-labelled `synthetic-<10 hex>` rows: migrated accounts and members `sj1`..`sj6`. `verify-railway-release.mjs`, the remote `club-browser.mjs`, backoffice views, and `member-session-browser.mjs` in hosted mode. |
| 6 | Scoped failure injection (new) | Exact DDL, scope, bounds and cleanup: `FAILURE_INJECTION.md`. Member `sj2` only. (a) revocation fails: `POST /api/logout` returns 503 `LOGOUT_NOT_COMPLETED`, session stays ACTIVE, cookie kept; trigger dropped; retry 200, REVOKED. (b) club-session delete fails after revocation: 503, REVOKED, club row kept; trigger dropped; retry 200; second retry 200. |
| 7 | Cleanup | `cleanupRun` first drops this run's injection objects, then deletes by label; post-run snapshot must equal the baseline digests; `remaining: 0`; runner deleted. |
| 8 | Rollback | One-off redeploy of `web-pr185` naming `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b` (not a staged pin), then read the running commit back. |

**Isolation proof (positive, before any write).** The certifier refuses to seed unless all of these hold: the application at `APP_URL` reports the approved commit through `/api/build-info`; Railway project and environment ids observed by the runner equal the test constants and differ from Live (`ab38df72-...`); `APP_ENV=preview`; the database host is the private test host and its identity hash equals the one the application reports; and a liveness nonce locked by the certifier through the database connection is visible to the application (proving both talk to the same database). Any mismatch ends the run `BLOCKED`, before a row is written.

**Execution exclusion.** The certifier takes the certification run lock (advisory lock 7204099, held on one dedicated connection for the whole run) before it touches a shared table; a second certifier or runner stops with "another certification run holds the run lock". Failure injection installs only while another session holds that lock and no other run's injection exists. Ordinary cleanup takes the same lock, so it cannot run under a live certification and works as soon as a dead run's lock is released by PostgreSQL. `CLEANUP_LABEL` is the exact run label; `all` is refused. Stray removal of unknown runs is a separate, owner-confirmed command and also refuses while any run is active.

**Acceptance criteria.** Browser: `release-verifier`, `remote-browser` and `member-session-browser` children exit 0, including logout failure (503 `LOGOUT_NOT_COMPLETED`, cookie kept, session ACTIVE), partial completion, retry (200) and employee separation (local only). API: `/api/build-info` equals the approved SHA before and after. Database: `databaseEffects` J16 checks all pass; after cleanup `remaining: 0`, zero `wfc_inject_*` triggers or functions, and the non-synthetic digest equals the baseline. Anything else is `FAILED`; a failed run is investigated, never re-asserted to pass.

**Expected temporary resources.** One short-lived runner service (a Node container, no volume, no domain, expected to run well under 30 minutes), one `web-pr185` redeploy to the candidate and one redeploy back, a few hundred synthetic rows and at most two triggers and two functions in the test database. No change to Live, `web`, the shared database schema, Cloudflare or DNS.

**Rollback functional checks** (same as the run-3 post-rollback check, which passed at `e90b4c44`): hosted commit equals `e90b4c44`; release verifier exits 0; the remote browser suite's backoffice checks exit 0 against the rolled-back deployment; source config and the 21 variable names equal the baseline; snapshot digests equal the baseline; `remaining: 0`. The new member-session journey is not run against the baseline, which predates the lifecycle code. Evidence that these checks work: request 3 result above. Not re-run now: that would need a deployment or test run, which the retention instruction forbids until approval.

**Scoped DDL.** Two triggers and two functions at most, each tied to one synthetic membership (or its one member session) of this run, self-disarming ten minutes after install, installed and removed in transactions with `lock_timeout 2s`, `statement_timeout 5s`, `idle_in_transaction_session_timeout 10s`. **Independent cleanup** if the runner dies: a one-off service `RUNNER_MODE=cleanup CLEANUP_LABEL=<label|all>` (refuses outside the test project and environment), or the plain SQL in `FAILURE_INJECTION.md`.

**Privacy.** The deployed page describes this deployment's actual processing: Railway hosting, Turnstile because the test service configures it, no domain or email claim (`PRIVACY_WORDING.md`). The journey does not assert wording beyond the existing tests.

**Writes.** Synthetic rows and the temporary triggers and functions, in the test database only. Nothing in Live, `web`, Cloudflare, DNS or Vercel.

**Limits.** Preview authentication stands in for the identity provider; production OIDC, real email, payments and R2 are not exercised. Employee entry is covered by local tests, not this hosted journey.

**After.** `web-pr185` stays until #185 and #186 merge and the test service is verified on the integrated release; then only `web-pr185` and its domain are removed (owner instruction).

**Approval requested (one decision):** (1) re-pin `web-pr185` to the stated SHA and read it back; (2) create and later delete the temporary runner `cert-runner-pr185`; (3) the scoped test-database DDL in `FAILURE_INJECTION.md`; (4) the cleanup and rollback above, including a one-off cleanup service if the runner dies. Nothing else.


## Hosted certification request 8: result (FAILED; certifier defects, not product defects)

Approved by the owner for exactly `1ba7eb6aab67e90cb5184154c82bcd01ade31759`; run in the test environment only. The documentation head at the time of the run was `75397a479ccd4853bb6da49dd125395e873143a8` (documentation-only on top of the candidate); the hosted-tested code SHA is the candidate, not the documentation head.

**Proofs before any write (all passed).** Application deployment `2a5a6bf9` built from `1ba7eb6a…` (read back from the deployment and the hosted commit check "hosted commit is the expected commit"). Runner deployment `f925b808` built from `1ba7eb6a…` after arming (one-off pinned redeploy; read back from the deployment, and the new isolation check "this runner was built from the expected commit" passed with runner `commitSha` `1ba7eb6a…`). Not Live, test project and environment, `APP_ENV=preview`, same database identity, private host, liveness nonce and run lock all passed.

**Verdict `FAILED`** (run label `synthetic-59d1d53326`). Completeness by suite (expected marker and count; exit code 0 for every child):
- release-verifier: completed.
- member-session-browser: completed, 25 of 25 (`member-session-browser: all 25 checks passed`). This is the suite that failed in request 7; sections 12a, 12b and 13a–13d passed hosted.
- backoffice-browser: completed, 8 of 8.
- remote-browser: exit 0, but the certifier recorded `completed: false`. The certifier's marker expects `N browser checks passed`; the remote journey prints `N remote browser checks passed against <origin>`. The suite ran and exited cleanly; the certifier could not recognise its closing line. Unit-test fixtures used the other wording, so no local test caught it.
- Database effects J11–J29: all passed except **J16**, detail `{"m":19,"u":19,"bridged":8}`. The check counts bridged accounts with the SQL pattern `sj_`, which matches one character, so the accounts of members `sj10` and `sj11` (added for the session-end tests) were not counted. 19 accounts equal the 9 expected plus 10 bridged once `sj10` and `sj11` are included. No duplicate was created; the expectation was wrong.

**Cleanup (found as required).** `cleanup.remaining: 0`, `injectionObjectsRemaining: 0`, `nonSyntheticRowsUnchanged: true`.

**Simulated versus injected faults.** In this hosted run the refused, held and aborted session-end requests (section 13) and the failed audit read in the backoffice suite are browser-side interception, that is, simulated network and API conditions. The only server-side injected faults are the scoped database triggers tied to member `sj2` (logout-failure scenarios); all were removed.

**Rollback.** `web-pr185` re-pinned to `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b` by a one-off redeploy (deployment `96ea210e`, commit read back). Functional rollback verification: the runner was re-pointed at `e90b4c44…` (source, `EXPECTED_COMMIT_SHA`, one-off redeploy, deployment `724d247f`) and ran the baseline's own certifier: verdict `HOSTED VERIFIED (preview authentication; not a production identity provider)`, release verifier 0, remote browser 0, `remaining: 0`, `nonSyntheticRowsUnchanged: true`, label `synthetic-3403130ce4`. Afterwards `cert-runner-pr185` was deleted. Read back: source branch and pinned commit equal the baseline, the domain `web-pr185-test.up.railway.app` is intact, the 21 variable names are unchanged, no staged changes, and the project lists the original ten services.

**What this does and does not show.** The session-end defect from request 7 is fixed on the hosted environment: the member-session suite completed 25 of 25. It does not make the run a pass, because the certifier mis-recognises one suite's closing line and mis-counts one database expectation. Both are in `scripts/certify-hosted.mjs`, so fixing them is a code change and needs a new candidate and a new approval; no code was changed after the approved run. Production is unchanged, both PRs are unmerged, Live was not touched.


## Hosted certification request 9: approval package (NOT APPROVED; nothing run)

**Candidate (code):** `53f334dc17d4dafbbe0eb5d14cfe3bbc4a9cc517` on `feat/integrated-public-experience`. The PR head will be later by documentation-only commits (`git diff 53f334dc <head> --name-only` lists only `docs/`); the hosted run deploys and tests exactly the candidate.

**What changed since request 8's candidate `1ba7eb6a`.** Only `scripts/certify-hosted.mjs` and `tests/node/certify-hosted.test.mjs` (plus documentation). No application or browser-suite code changed, so the product behaviour request 8 exercised (member-session 25 of 25, backoffice 8 of 8) is the same code.
1. The remote-browser completeness marker now matches the line the suite prints (`N remote browser checks passed against https://…`). A test reads `tests/e2e/club-browser.mjs` and fails if that line changes, and the local-mode line `N browser checks passed` no longer satisfies the hosted requirement.
2. J16 counts bridged accounts with `bridgedAccountCount` (regex `sj[0-9]+`) instead of the one-character wildcard `sj_`. A database test seeds the canonical member, `sj1`..`sj11` and two look-alike addresses and requires 11.
Both new tests fail on the request 8 code (mutation check: restoring the old marker and wildcard fails tests 1, 5, 8 and 9) and pass on the candidate.

**Local evidence at the candidate.** `certify-hosted.test.mjs` 9 of 9; kernel suite, typecheck and `production-authorization:check` (16 workflows) green. Exact-head CI at `53f334dc`: conformance (2), falsify and enrollment-contract all success. The `Vercel: Deployment was blocked` status is the retired app, not a required check.

**Scope, procedure and boundaries: the same as request 8.** Re-pin `web-pr185` (test environment `ba7d32c1…` only; Live `ab38df72…` never touched) by one-off redeploy with commit read-back; create `cert-runner-pr185` pinned to the candidate, idle first, armed by variable plus one-off pinned redeploy, runner commit read back; the certifier proves application SHA, runner SHA, database and environment isolation and execution exclusion before any write; labelled synthetic fixtures and scoped failure injection only; every suite needs its closing line and count (release-verifier `"ok":true`, remote browser line, member-session 25, backoffice 8); J11–J29 all pass; cleanup `remaining: 0`, `injectionObjectsRemaining: 0`, non-synthetic digests unchanged. Then roll `web-pr185` back to `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b`, verify the rollback functionally with the baseline's own certifier (as in request 8), delete the runner, and confirm source, domain, the 21 variable names, the ten original services and no staged changes. On any failure: stop testing, clean up, restore the baseline, report as found. Any code change lapses the approval. Both PRs stay unmerged and production unchanged. Browser-simulated network and API faults are reported separately from the server-side injected database triggers.

**Approval requested (one decision):** run hosted request 9 for exactly `53f334dc17d4dafbbe0eb5d14cfe3bbc4a9cc517` within the scope above.


### Request 8 record attached to request 9 (as the approver asked)

**Unresolved application failure: none observed.** Every application journey that the certifier could judge passed; the one suite whose completion it could not judge is named below.

| Item | Request 8 result |
|---|---|
| Isolation (before writes) | all checks passed, including application commit, runner commit, not Live, test project and environment, `APP_ENV=preview`, same database identity, private host, liveness nonce, run lock |
| release-verifier | exit 0, `"ok":true` seen, completed |
| member-session-browser | exit 0, `member-session-browser: all 25 checks passed` seen, completed |
| backoffice-browser | exit 0, `backoffice-browser (hosted): all 8 checks passed` seen, completed |
| remote-browser | exit 0 (the suite sets a non-zero exit on any failed check), but its closing line was **not recognised and the report keeps no child output**, so its check count is unproven; request 9 proves it |
| Database effects | 15 checks reported: 14 passed, 1 failed (J16, an expectation that ignored `sj10`/`sj11`; the 19 accounts equal 9 expected plus 10 bridged, so no duplicate existed) |
| Cleanup | `remaining: 0`, `injectionObjectsRemaining: 0`, `nonSyntheticRowsUnchanged: true` |
| Functional rollback | baseline `e90b4c44` certifier on the re-pointed runner: `HOSTED VERIFIED`, release verifier 0, remote browser 0, `remaining: 0`, `nonSyntheticRowsUnchanged: true` (label `synthetic-3403130ce4`) |
| Environment after | source and pinned commit equal baseline, domain intact, 21 variable names unchanged, no staged changes, ten original services, runner deleted |

So the record shows two certifier defects (marker; J16 expectation) and one evidence gap (remote-browser count not captured), all in the certifier, none in the application journeys.

### Local evidence at the candidate (recorded with exit status)

`pnpm test:kernel` at `339fc182` (candidate `53f334dc` plus docs only): `# tests 1252`, `# pass 1252`, `# fail 0`, `# cancelled 0`, `# skipped 0`, exit status 0. `certify-hosted.test.mjs`: 9 of 9. Exact-head CI at `53f334dc`: conformance (2), falsify and enrollment-contract success.


## Hosted certification request 9: result (FAILED in one application journey; certifier fixes confirmed)

Approved for exactly `53f334dc17d4dafbbe0eb5d14cfe3bbc4a9cc517`; run in the test environment only (run label `synthetic-ce33fd2ae6`). The documentation head at approval was `853db9ad9c80e6a5e664243f532a037eeb15d9fe`; the hosted-tested code is the candidate.

**Proofs before any write (passed).** Application deployment `25198ff6` and runner deployment `5794b5dc` were both built from `53f334dc…` (commit read back for each; the runner-commit isolation check passed with `commitSha` `53f334dc…`); not Live, test project and environment, `APP_ENV=preview`, same database identity `5d398508…e799be`, private host, nonce, lock.

| Item | Result |
|---|---|
| release-verifier | exit 0, completed |
| remote-browser | exit 0, completed: the corrected closing marker was recognised (request 8 defect fixed); its output shows every check `ok` |
| backoffice-browser | exit 0, completed, 8 of 8 |
| member-session-browser | **exit 1, not completed.** `page.waitForFunction: Timeout 8000ms exceeded` at `tests/e2e/member-session-browser.mjs:299`, section 12a (tab 1 is bridging as member 1 with its response held; tab 2 signs in as member 5; the held response is released; tab 1 must report `identityChange === 'other'` within 8 s). Sections before 12a had passed |
| Database effects J11–J29 | all 15 reported checks passed, including J16 (request 8 defect fixed) |
| Cleanup | `remaining: 0`, `injectionObjectsRemaining: 0`, `nonSyntheticRowsUnchanged: true` |

**Unresolved application question.** Section 12a passed hosted in request 8 on byte-identical `public/member-auth.js` and suite code, and passes locally (26 of 26 on the current head). The product code did not change between the two runs, so this is either an intermittent hosted timing effect in the test's 8 s bound or an intermittent product race; the evidence does not distinguish them and no cause is claimed. It needs a controlled reproduction (hosted-like latency on the release of the held response and the second tab's sign-in) before another hosted request.

**Rollback (found as required).** `web-pr185` re-pinned to `e90b4c44…` (deployment `5bedb400`, commit read back). Functional verification: the runner re-pointed at `e90b4c44…` ran the baseline's own certifier, `HOSTED VERIFIED`, release verifier 0, remote browser 0, `remaining: 0`, `nonSyntheticRowsUnchanged: true` (label `synthetic-ceb8655f5a`); runner deleted. Read back: source and pinned commit equal baseline, domain intact, 21 variable names unchanged, no staged changes, the ten original services.

**Fault classes.** Section 13 and the failed-audit read use browser-side simulated conditions; the only server-side injected faults are the scoped database triggers for member `sj2`, all removed.

## Hosted certification request 10: result (APPROVED AND RUN FOR `e8fe6ce3237a1444e250e88d4c534a5576d468ed`: **HOSTED VERIFIED**, 2026-12-29)

Authorized by the owner's WFC-M4 mandate for exactly this SHA; run once.

| Item | Result |
|---|---|
| Application | `web-pr185` redeployed at `e8fe6ce3`, deployment `a046e24f-d40b-4cbb-9a8d-f9815d2ac0e8`, SUCCESS, `meta.commitHash` read back |
| Runner | `cert-runner-pr185` built from the same commit, deployment `df4f4b57-700c-4b02-aec1-d7aae7162aff` (restart policy NEVER, armed once) |
| Pre-flight | baseline recorded first: 10 services, `web-pr185` at `e90b4c44` SUCCESS, nothing staged; exact-head CI green at `e8fe6ce3`; the certifier's own isolation proof ran before any write |
| Verdict | `HOSTED VERIFIED (preview authentication; not a production identity provider)`, label `synthetic-4d409dc651` |
| Suites (each `ran`, `exitCode 0`, `completed true`, `ok true`) | release-verifier; remote-browser; member-session-browser (expected 25); backoffice-browser (expected 8); backoffice-stale-responses (expected 9) |
| Database effects | J11 to J29 all passed (J29: employee authority created no grant or membership beyond the two labelled fixtures) |
| Cleanup | `remaining 0`, `injectionObjectsRemaining 0`, `nonSyntheticRowsUnchanged true` |
| Rollback | `web-pr185` redeployed at `e90b4c44` (deployment `0446a3d9-8347-4a6c-8697-e25b708b73db`, SUCCESS) |
| Functional rollback check | baseline runner deployment `88419593-0c0d-4b41-845b-9c6c20102857` from `e90b4c44`: `HOSTED VERIFIED`, label `synthetic-463de49242`, `remaining 0`, `nonSyntheticRowsUnchanged true` |
| Inventory after | runner deleted; the original 10 services; no staged changes (the delete took about two minutes to apply) |

26 local versus 25 hosted member-session checks: section 10 (employee session is a separate representation) needs the local harness to mint an employee session and is skipped hosted by design; hosted employee entry is covered by the remote suite. The suite asserts the expected count for each mode.

Limits that still apply: preview authentication, not a real identity provider; the test database, not production; no email, payment or R2 path exercised. This verifies the functional rollback path only; it says nothing about database restore or rollback after production writes.

## Request 10 package (as approved; kept for the record)
Replaces the earlier draft of this section. It is a proposal for the owner; no hosted action has been or will be taken until it is approved in writing for exactly these SHAs. Any candidate change lapses it.

**Candidate (application and runner, both built from the same commit):** `e8fe6ce3237a1444e250e88d4c534a5576d468ed` on `feat/integrated-public-experience`. Compared with request 9's `53f334dc` the runtime changes are `public/member-auth.js` (bounded requests, declared budget, explicit end confirmation, one end per credential, owed reconcile) and `public/backoffice.js` (stale-response guards, via #185). Test changes: 12a asserts either valid cookie order; `member-session-ordering.mjs` (local only, needs the harness, not in the image); `backoffice-stale-responses.mjs` now also runs against the hosted UI; the certifier requires it. Docs-only commits after it do not change the candidate; the runner is built from the named `commitSha`.

**Target and baseline:** existing service `web-pr185` (`73da2c5f-c983-4239-aa41-077bf37ef127`) in the Railway test environment `ba7d32c1-670f-44a1-89f6-42a1b0eb6c7a`; verified baseline source branch `feat/backoffice-foundation`, commit `e90b4c44b5cdb4bf4fafecc39b66aa7bc82fe7b`, 21 variable names, 10 services. The live environment `ab38df72…` is never touched.

**Procedure (unchanged from requests 8 and 9):** re-pin `web-pr185` to the candidate and read back `meta.commitHash`; create the temporary `cert-runner-pr185` from `ops/certify-runner/Dockerfile` at the candidate (restart policy NEVER, variables by reference to `web-pr185`, idle until armed); arm and run once; read the report from its logs; roll `web-pr185` back to `e90b4c44`; run the baseline functional certifier (`HOSTED VERIFIED`, `remaining 0`, `nonSyntheticRowsUnchanged true`); delete the runner and confirm the original 10 services.

**Isolation proof before any write (the certifier refuses otherwise):** not the Live environment; test project and environment ids; `APP_ENV=preview`; application commit equals `EXPECTED_COMMIT_SHA`; runner commit equals the same; database identity hash `5d398508…e799be`; private database host; nonce; exclusive lock (one run at a time).

**Fixtures and injection:** `synthetic-<10hex>` rows only (members `sj1..sj11`, backoffice participants `P-bo-grantor` and `P-bo-grantee` with a global catalog grant and a `catalog/`-scoped support grant), two scope-limited preview-API credentials minted per run and passed only in child environments. Scoped failure injection as in `FAILURE_INJECTION.md`; interrupted-run cleanup deletes by label.

**Required suites; each needs exit 0 and its closing line (the certifier rejects a silent exit 0):**

| Suite | Expected closing line |
|---|---|
| release-verifier | `"ok":true` |
| remote-browser | `N remote browser checks passed against https://…` |
| member-session-browser (includes two-tab 12a and retry journeys) | `all 25 checks passed` (hosted; 26 locally) |
| backoffice-browser | `(hosted): all 8 checks passed` |
| backoffice-stale-responses (**controlled-response tests against the hosted UI**: the browser holds real hosted answers and releases them after sign-out, account switch or a newer request) | `(hosted): all 9 checks passed` |

Then database effects J11 to J29, cleanup (`remaining 0`, `injectionObjectsRemaining 0`), and the non-synthetic content-digest comparison (`nonSyntheticRowsUnchanged true`).

**Image check:** `ops/certify-runner/Dockerfile` copies `lib/`, `scripts/{certify-hosted,verify-railway-release,failure-injection}.mjs` and the four hosted suites in `tests/e2e/`, and `certify-hosted.test.mjs` builds that tree and loads every invoked script (the test that caught request 8's gap). `member-session-ordering.mjs` and the harness are intentionally absent: they are local-only.

**Limits to state when reading a pass:** preview authentication stands in for the identity provider (`MEMBER_AUTH_PREVIEW_*`, `PREVIEW_API_AUTH_SECRET`); no real employee identity provider, email, payment or R2 path is exercised; the hosted run proves the candidate on the test database, not production.

**Approval requested:** run this package once for the exact SHA above and report the result, whatever it is. Not requested: any merge, DNS, scheduler, production or live-environment action.

## Enterprise recovery evidence boundary — 2026-12-30

All earlier hosted reports above remain historical and exact-runtime-scoped. The current combined candidate is not frozen or hosted certified. #220 exact-head conformance and Production Access v2 passed; [fixture Chromium failed (0/4)](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52878365566) at shared initial CTA wait; it was an isolated HTTP fixture, not a hosted test. Require new combined exact SHA, actual Railway/Cloudflare staging runtime and migration identities, real isolated PostgreSQL and browser journeys with two members + separate employee, failure/rollback, teardown and independent review following E1–E9 in [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md). Record exact evidence without credentials, customer records or private configuration, in the exact-candidate package. Do not reuse earlier hosted results after code/config/migration changes as release evidence.
