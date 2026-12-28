# WFC-184 certification record

> **Status update after the merge (squash commit `cc03c66f`).** PR #184 was merged on the owner's explicit approval at head `bcb8b4cb`, "for integration and supervised UAT, accepting the documented provisional rollback evidence". That approval is an **owner-approved exception** to gate G14. It is not evidence that an independent review took place, and no independent human review is recorded. G17 remains **PROVISIONAL**: the rollback was exercised on the test environment, but the hosted functional check of the rolled-back candidate has not been run. Production deployment, DNS cutover, real authentication activation, live transactions and customer communications were not authorized by that approval.

**Certification state: HOSTED VERIFIED — AWAITING INDEPENDENT (HUMAN) APPROVAL.** Not "CERTIFIED — READY FOR MERGE": gate G14 (an independent reviewer's approval on the PR) is not met, and G17 is provisional (see below). PR #184 is not merged.

## Integrated application milestone (PR #185 and PR #186): verdict

**NOT CERTIFIED — DEFECTS OPEN.** Hosted run at `623d7967` FAILED: member sign-in through the real UI is ended by the page within a second in a preview deployment (see `HOSTED_EVIDENCE.md`, request 5 result). Fixed in the candidate described in `MEMBER_SESSION_AUTH.md` (local and CI evidence only); a new hosted run (request 6, not approved) and independent review are still missing. The milestone "certified for merge and supervised UAT" needs the three items marked missing below; none of them may be supplied by the author of the code.

| Evidence class | State |
|---|---|
| Local tests | Passed on the candidate: kernel suite pass / 0 fail (see PR #186 description for the count at the candidate head), `failure-injection` 11, `railway-release-control` 14, the four browser suites exit 0 (`member-session-browser` includes logout failure, partial completion and retry). |
| Exact-head CI | Verified on the final candidate head only (see the PR #186 description for the full SHA and the check results). Earlier heads' results do not transfer. |
| Hosted preview authentication | Only older candidate `20a04e4e` was hosted-verified. The logout, privacy, release-control and failure-injection changes since are **not** hosted-verified: Request 4 was approved for `fe82f2c9` but stopped before any write: the runner image lacked two files (fixed, test added). **MISSING — owner approval of hosted request 5** for the new head (`HOSTED_EVIDENCE.md`). |
| Real identity-provider verification | Not done; production OIDC is a cutover gate. |
| Independent review | **MISSING.** No reviewer other than the author has approved either PR; self-review is not counted. |
| Owner-approved exceptions | Only the earlier #184 merge for supervised UAT. None for #185 or #186. |
| Production readiness | Not claimed. Gates open: production OIDC, backup and isolated restore evidence (Live backup runs only on 29 February), Railway scheduler activation with a single owner, real email and R2, final migration and write reconciliation, privacy and operator approval, DNS cutover and Worker retirement, rollback limits after new writes, and the `main` ruleset (owner must apply it). |

Defects found in this round and fixed (all with regression tests): the Railway release control accepted any environment variables as its target, accepted an unrelated latest SUCCESS deployment as proof, did not check the served build identity, and reported containment as done after persisting OFF without redeploying and observing the closed boundary; the failure-injection expiry used `now()` (fixed at transaction start) instead of the wall clock, the retry bounds were asserted but not measured, ordinary cleanup accepted `all` and could run under a live certification, and nothing proved exclusive execution before installing. Vercel is retired; remaining Vercel files are legacy cleanup, not a hosting decision.

- Deployed web candidate: `37853561c62103b010e789ed062a8c9f6bd428ae` on Railway `test` (project `985c07e4-…`, environment `ba7d32c1-…`, service `bfbb43cb-…`). Hosted certification ran against deployment `c3e27a72-d4f4-4b72-9433-541c8ad4d491`; after the rollback exercise the same commit was redeployed as `22746c3b-d0a2-45c7-800e-7813106c4180` (SUCCESS). The hosted suite was not re-run against `22746c3b`: same commit, and the rollback exercise changed no data.
- PR head: see the PR description for the final head. Every file that differs between the deployed candidate and the head is a document, `ops/certify-runner/Dockerfile`, `scripts/certify-hosted.mjs` or `tests/node/certify-hosted.test.mjs` (verified with `git diff --name-only 37853561..4e419a76`); no file under `api/`, `lib/`, `server/`, `public/`, `worker-app/` or `packages/` differs, so the web service needs no redeploy for them.
- Base `main` = `b1b252af6acae213a7b2e33beac5564662ced000`, unchanged, unprotected (see `RELEASE_GOVERNANCE.md`).
- Detailed hosted evidence: `HOSTED_EVIDENCE.md`. This record contains no secret and no personal data.

## Migrated-account confirmation (specification)

- Authority: the existing canonical employee mechanism only (OIDC + step-up + live employee session in production-class environments; the existing preview API token in the isolated test environment). Required: an active global grant with `operator:support.manage` or `authority:owner`. Catalog-only, broadcast-only, member-only, target-scoped, expired, revoked, suspended-binding and forged credentials get no page (404) and no action (403). State-changing requests need the exact `Origin`.
- Review page `GET /admin/crosswalk[?state=PROPOSED|CONFIRMED|QUARANTINED|NO_MATCH]` shows: account id, state, masked club email (first letter only), proposed membership id, member number and standing, whether a verified application email matches, conflicts (more than one matching membership, ineligible membership, membership already linked), reviewer and time. It never shows password material, sessions, tokens, or unmasked contact data. Strict CSP (script nonce, `frame-ancestors 'none'`).
- Action `POST /api/crosswalk/confirm {account_id, membership_id, version}` runs in one transaction: advisory lock per membership; row lock on the crosswalk row; refuses unless the row is still PROPOSED for the same membership and the same proposal version (`PROPOSAL_CHANGED`), no other account holds a CONFIRMED link to it, the membership is ACTIVE with standing ACTIVE/GRACE, a verified approved application email equals the account email and resolves to exactly one membership, the reviewer is not the membership's own participant, and the reviewer's authority is re-checked against live canonical state just before the write. Then: state CONFIRMED, reviewer `employee:<participant>` and time, legacy sessions of that account ended, audit event `crosswalk.confirm`, commit. Any failure (including an audit-write failure) rolls everything back. An identical replay returns `replayed:true` and writes nothing. A partial unique index makes a second CONFIRMED link to one membership impossible at the database level.
- Handover: after confirmation the account keeps its id, votes, login history, settings and notes; canonical member sign-in (`/api/club-session`) attaches to that same account. Password-era sessions (not opened from a member session) are ended at confirmation and are removed on sight afterwards, so the legacy password path cannot bypass membership rules. Club sessions opened from a member session die with it and with the membership.
- Never done: no membership created or changed, no member number touched, no employee authority or purchasing right granted. Quarantined and unmatched records are never auto-confirmed (refused `NOT_REVIEWABLE`).

## Defect register

| ID | Sev | Finding (root cause) | Correction | Regression test | Commit |
|---|---|---|---|---|---|
| D-01 | High | Migrated accounts could only be linked by a proposal; no reviewed confirmation existed, so handover was undefined | review page, transactional confirm, DB uniqueness | `tests/node/club-crosswalk.test.mjs` (9) | `11bc2bb`, `ec51d19` |
| D-02 | High | A confirmed account could still hold a password-era session that never died with membership state | sessions without a member session are ended at confirmation and per request | `club-crosswalk` handover; `club-employee` human-confirmed test | `11bc2bb` |
| D-03 | Med | Two accounts could be proposed for one membership and both confirmed | partial unique index on CONFIRMED + lock + refusal | `club-crosswalk` race and DB-constraint test | `11bc2bb` |
| D-04 | Med | Owner-scoped preview token did not cover the three club areas (inconsistent with the canonical owner action) | owner token expands to all club scopes | `club-employee-preview` | `11bc2bb` |
| D-05 | High | The credential script printed raw tokens for shell `eval`, only checked `APP_ENV`, and could only run where the private database was reachable | replaced by `scripts/certify-hosted.mjs`: in-process mint, no printing/argv/eval, isolation proof by database identity, labelled cleanup that also covers partial seeds | `tests/node/certify-hosted.test.mjs` (4) | `ec51d19` |
| D-06 | Med | Seeding failure half-way left rows (cleanup keyed on a completed seed) found while rehearsing | cleanup keyed on the run label, set before any write | `certify-hosted` "cleanup also runs" | `ec51d19` |
| D-07 | Med | Migration importer had no source provenance check | `--expect-sha256`, report carries `source_sha256`, per-table accounting asserted | `worker-app/test/migration.test.mjs` (12) | `ec51d19` |
| D-08 | Low | Review page used an `unsafe-inline` script policy | per-response nonce CSP | `club-crosswalk` CSP test, browser click | `ec51d19` |
| D-09 | Low | Earlier: a pre-existing infinite rewrite in `employee-terminology.js` hung the employee page | fixed in an earlier commit (`01dfdba`) | `tests/e2e/employee-entry-ui.mjs` | `01dfdba` |
| R-01 | Med | Isolation proof compared only a database fingerprint; a clone, restore or replica of the Live database would also match, and expectations could be changed by environment variables (independent review F1) | liveness nonce held as an advisory lock by the runner and observed by the hosted service; private test host pinned on both sides; project/environment are constants; runner's own Railway ids required; run lock | `certify-hosted` hardening test | `37853561` |
| R-02 | Med | Cleanup left `club.audit_log` rows (F2) | audit rows removed and counted; items and employee access verified | `certify-hosted` happy path | `37853561` |
| R-03 | Med | `migrate-d1` upsert could overwrite a CONFIRMED or REJECTED crosswalk row on rerun (F3) | upsert refuses those states | `club-crosswalk` | `37853561` |
| R-04 | Med | Confirmation and the club-session bridge used different advisory-lock keys and locked rows in opposite order (F4, F6) | same per-membership key; users row locked before the crosswalk row | `club-crosswalk` shared-lock test | `37853561` |
| R-05 | Low | Confirm did not require a verified or enabled club account (F7); loose input validation, unbounded body, truncated listing order (code review) | `ACCOUNT_EMAIL_UNVERIFIED`, `ACCOUNT_DISABLED`; strict validation (400), 413 on oversize, PROPOSED listed first with a truncation note | `club-crosswalk` hardening test | `37853561` |
| R-06 | Low | Runner image loaded shared ES modules as CommonJS; child processes lost `PLAYWRIGHT_BROWSERS_PATH` | `type=module`; variable passed through | hosted runs 1-2 | `197c59e`, `ba1568a4` |
| R-07 | Low | Certifier expectations J16 (accounts) and J25 (legacy sessions) ignored the member bridge that the real browser run exercises | J16 allows the one bridged member account; J25 counts only sessions not opened from a member session | `certify-hosted` happy path now signs the members in | `4e419a76` |
| H-01 | Blocker (hosted) | No site password and no execution location that can reach the private-only test database | not code; see Outstanding | n/a | n/a |

No critical or high finding is open in code. Open items are governance and cutover decisions, listed below; accepted residual risks are listed under the security review.

## Security review

**Independent review (separate-context reviewers).** Two read-only reviewers, run in separate contexts that had no part in writing the code, reviewed the whole PR: a security auditor and a code reviewer. They gave findings only; neither approved anything, and neither substitutes for a human reviewer's approval on the PR (G14).

Verdicts on the priority areas (security audit): crosswalk authorization, no bypass found; transactional identity integrity, holds; concurrent confirmation and replay, holds; employee revocation during confirmation, re-checked against live state before the write (one small residual, below); legacy session invalidation, holds; canonical Member Number, never written; audit-write failure, the whole transaction rolls back; synthetic cleanup, fixed (R-02); credential leakage, no value printed (the scrubber removes literal values only); production access, production-class environments refuse the preview path and the probe answers 403 outside `preview`. The stress test of the database-isolation check found that caller-controlled configuration could previously change the proof; that is corrected (R-01) and tested (a clone is simulated by a mutated nonce and refused; environment overrides are ignored; missing local Railway ids and a wrong host are refused).

All material findings were corrected (table above) and the affected gates re-run. Not corrected, with reason:

- **Residual 1** (audit F5): the revocation re-check runs on a second connection, so an employee revoked in the milliseconds between the check and the commit can still complete one audited confirmation; and about ten simultaneous confirmations from authorized employees can occupy the connection pool until they finish. Both fail closed and need an authorized caller; accepted.
- **Residual 2** (F8, F9): `FOR SHARE` on canonical tables needs write privilege for the application role (true today); `authorize(req,'authority:owner')` is unreachable and fails closed.
- **Residual 3** (F10, F11): the output scrubber matches literal values only; the isolation probe exposes project and environment ids to anyone past the site gate (preview only); adding `worker-app` to the workspace widens the dependency surface.
- **Residual 4** (code review): `public/member-auth.js` posts the member bearer token to `/api/club-session` after sign-in in every environment (a 404 while `CLUB_SITE_ENABLED` is off); the club employee state is process-global, one mount per process; a lookbehind regular expression in `public/employee-terminology.js` fails on Safari before 16.4; a little dead code after an early return in the port edit.

Earlier in-session review (the implementer's own, kept for history, not independent): forged, expired, revoked, mismatched and wrong-scope credentials; scope escalation; direct endpoint access; session separation; cross-origin POST; forged internal header; IDOR; parameterized SQL; audit attribution; legacy `is_admin` inert; test-to-production crossover. Limit: the production employee path is exercised only with a stand-in identity verifier.

## Migration and data integrity

Importer `worker-app/tools/migrate-d1.mjs` (scratch databases only, no production migration): ids preserved; existing rows compared, never overwritten (drift fails the run); every table reports `source_rows = inserted + already_present + drift` (asserted); content digests; relationship checks; sessions and one-time tokens deliberately not migrated; `is_admin` imported as 0 and former admins listed for review; crosswalk writes only to `club.identity_crosswalk` (canonical tables are read, compared before/after and unchanged); unique verified match is only PROPOSED, shared contact QUARANTINED, names never match; dry run changes nothing; partial failure rolls back and a clean rerun succeeds; a human CONFIRMED decision survives reruns; report holds no emails or password material; source checksum can be required. 12/12 pass (including the canonical-schema test, which needs `CANON_DATABASE_URL`).

## Verification evidence

Local (this session's container, PostgreSQL 16 scratch databases; commit `37853561`, certifier tests re-run on `4e419a76`):

| Command | Result |
|---|---|
| `pnpm build`, `pnpm typecheck` | pass |
| kernel suite with `TEST_DATABASE_URL` | 1141 tests, 1141 pass, 0 skipped |
| worker-app suite | 37 pass |
| `club-*` plus `certify-hosted` tests | 47 pass, 0 skipped (`certify-hosted` 5/5 after the J16/J25 change) |
| `canon:check`, `traceability:check`, `journeys:check`, `migrations:verify`, `production-authorization:check`, `port-worker --check` | pass |
| `tests/e2e/club-browser.mjs` (local Chromium) | 47 checks pass |
| rollback compatibility rehearsal (local) | old schema re-applies twice over the new schema; old code serves and bridges to the preserved account; confirmed link, audit row and member number intact; no destructive change needed |

Exact-head CI: `conformance` (x2), `falsify` and `Vercel Preview Comments` success on `37853561`, `197c59e`, `ba1568a4` and `4e419a76`; the final head is re-checked after the documentation commit (PR description).

Hosted (Railway `test`, from a temporary runner inside the environment): run 3 returned **HOSTED VERIFIED (preview authentication; not a production identity provider)**: isolation 10/10, release verifier exit 0, remote browser suite exit 0 with every journey `ok`, database effects all pass, synthetic cleanup `remaining: 0` and `nonSyntheticRowsUnchanged: true`. Runs 1 and 2 failed for runner and certifier defects (R-06, R-07), not application defects. Per-journey evidence and the isolation attestation: `HOSTED_EVIDENCE.md`.

Rollback exercise (Railway `test`, no schema change, no production):

1. `web` rolled back to the previous test candidate `01dfdba` (deployment `85990e7b-e969-4784-81cb-119cedad25b6`, SUCCESS). Its pre-deploy migration step reported "database is up to date" against the database that already held the newer additive objects; the process listened normally and the gate answered 401.
2. The final candidate was restored: `37853561` as deployment `22746c3b-d0a2-45c7-800e-7813106c4180`, SUCCESS, gate 401.
3. Limits: while rolled back, only the anonymous gate response and the start-up log were observed hosted; functional use of the old candidate against the new schema was proven by the local rehearsal only. Railway built the branch head instead of the pinned commit on the first pin attempt, so the rollback used a commit-pinned redeploy. A source pin for the final commit remains staged (patch `6ac80b21`) and unaccepted because the accept call waited on an unanswered prompt; the service runs the correct commit regardless.

## Journey status (J01 to J30)

Hosted, run 3 (Chromium inside Railway against the test site): J01-J04 (gate, build identity, entry), J05, J06, J07, J08, J09, J10, J11 (API and real button click), J15, J17, J18, J19, J20, J21 (replay and simultaneous), J22, J23 (already-revoked member session), J25, J26, J27, J29. Orchestrator database checks, all passed: J11, J12, J13, J14, J16, J17-J20, J21 (one audit event), J24, J25, J28. J30 (synthetic cleanup): `remaining: 0`.

Limits: hosted employee authentication is the preview token mechanism, not a production identity provider; mid-session revocation of a member session (J23) is proven by the local browser run, the hosted run covers an already-revoked session; a revoked canonical employee session is covered only by local canonical-mode tests.

## Gate scorecard

| Gate | Result | Note |
|---|---|---|
| G01 Baseline | PASS | PR, main, CI, Railway and deployment history re-inspected; deployed-to-head difference limited to docs, runner Dockerfile, certifier and its test |
| G02 Functional completeness | PASS | confirmation end to end (server, page, tests) |
| G03 Canonical identity | PASS | no second membership, number or authority; DB uniqueness; hosted J12-J14 |
| G04 Data integrity | PASS | transactional, concurrent, rollback, migration reconciliation; hosted J21 |
| G05 Security | PASS | separate-context review completed, material findings corrected and re-tested; residuals documented and accepted; no human sign-off (see G14) |
| G06 Credentials | PASS | hosted run used only protected references (`${{web.*}}`); no value printed, passed in argv or committed; report scrubbed; runner deleted |
| G07 Local verification | PASS | table above |
| G08 Test isolation | PASS | hosted attestation from inside the test environment: not Live, project and environment constants, private host on both sides, identical database identity, liveness nonce observed; hardened against caller-controlled configuration |
| G09 Hosted deployment | PASS | `37853561` deployed (`c3e27a72`, restored as `22746c3b`), variables unchanged |
| G10 Release verification | PASS | release verifier exit 0 in run 3 |
| G11 Browser verification | PASS (preview auth) | every mandatory remote journey ok in run 3; limits above |
| G12 Regression | PASS | kernel 1141, worker 37, club 47, browser 47 |
| G13 Exact-head CI | PASS on `4e419a76`; final head re-checked after docs | see PR description |
| G14 Review | **NOT MET** | the separate-context review is recorded under G05, but no human independent reviewer has approved the PR; none was approved on anyone's behalf (0 reviews) |
| G15 Integration | PASS | mergeable state clean; `main` unprotected, so governance is not platform-enforced (`RELEASE_GOVERNANCE.md`) |
| G16 Documentation | PASS | this record, `HOSTED_EVIDENCE.md`, `RELEASE_GOVERNANCE.md`, README, FEATURE_REGISTER, MIGRATION, RAILWAY_READINESS |
| G17 Rollback | **PROVISIONAL** | exercised on Railway `test` (rolled back to `01dfdba`, restored `37853561`); additive-schema compatibility proven locally; hosted functional behaviour of the rolled-back candidate not exercised |
| G18 Governance | PASS | see declaration; branch protection recommended, not applied |

## Merge blockers versus cutover decisions

**Merge blockers:** G14 (a human independent reviewer's approval); G17's hosted functional check unless the owner accepts the documented limit; the `main` ruleset is recommended before merge and is the owner's decision.

**Production cutover decisions (not merge blockers):** R2 retained as the initial image storage direction (S3 credentials still needed); no former club administrator receives real authority (none imported); privacy-text approval; real identity-provider activation and verification of the production employee path; production scheduler ownership (Railway cron or Vercel, never both); Cloudflare Worker retirement sequence and DNS; backups on `Live` (parked on 29 February schedules, observed).

## Outstanding items by class

1. **Merge**: an independent human review and approval of PR #184 (G14); decision on applying the `main` ruleset in `RELEASE_GOVERNANCE.md`.
2. **Optional before merge**: a hosted functional pass of the rolled-back candidate (needs a second temporary runner) to move G17 to PASS.
3. **Production cutover**: the list above.
4. **Future**: bulk review tools; residuals 1-4; stronger access for the preview-only isolation probe.

## Production safety declaration

Based on this session's actions: PR #184 not merged; no production or `Live` deployment, variable or database change (Railway changes were limited to the `test` environment: web source pins and redeploys, and one temporary runner service created and then deleted, with no public domain, TCP proxy, volume or schedule); the runner reached the database only over the private network and PostgreSQL was not exposed; no DNS, Cloudflare Worker or Cloudflare account change this period; no employee grants; no real employee, payment, settlement or customer message; no authentication, site-gate or approval control weakened; the site password, database URL and signing credentials were used only through Railway reference variables and were not read, printed, copied or committed. Runner cost: one small container for a few minutes per run plus three image builds, judged immaterial. Limitation: the Cloudflare and `Live` statements rest on this session's tool calls, not on an independent audit log.
