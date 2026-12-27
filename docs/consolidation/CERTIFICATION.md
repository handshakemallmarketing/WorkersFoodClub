# WFC-184 certification record

**Certification state: HOSTED VERIFICATION BLOCKED** (implementation complete; locally verified; exact-head CI passed on the candidate; hosted verification and independent review outstanding).

Candidate: `ec51d1936c8912ab040dd625d59cbae6693a07b3` (branch `integration/workersfoodclub-consolidation`, PR #184, draft, mergeable state `clean`, base `main` = `b1b252af6acae213a7b2e33beac5564662ced000`, unchanged). Deployed to Railway `test`, deployment `f1f70830-6b26-4951-b47f-5bbcb7ebdb31`, SUCCESS. Later commits that change only documents are identified separately in the PR description with their exact diff. This record contains no secret and no personal data.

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
| H-01 | Blocker (hosted) | No site password and no execution location that can reach the private-only test database | not code; see Outstanding | n/a | n/a |

No critical or high finding is open in code. Open items are access and governance, listed below.

## Security review (adversarial, performed in-session by the implementer; not an independent review)

Covered with tests: forged, expired, revoked, mismatched and wrong-scope credentials; exact-scope escalation; direct endpoint access; member/employee session separation (separate cookies); cross-origin POST; forged internal `x-club-employee` header (stripped by the host); IDOR (masked contact data, per-record confirm with version binding); SQL (all parameterized); concurrency and replay; audit attribution and rollback; legacy `is_admin` inert (CHECK constraint, never imported as authority); test-to-production crossover (production-class environments refuse the preview path; the isolation probe answers 403 outside `preview`; the orchestrator refuses production hosts and the Live environment id). Route coverage is listed in `FEATURE_REGISTER.md`. Limits: the employee path in production-class environments is exercised with a stand-in identity verifier, not a real identity provider; this was not enabled and is not certified.

## Migration and data integrity

Importer `worker-app/tools/migrate-d1.mjs` (scratch databases only, no production migration): ids preserved; existing rows compared, never overwritten (drift fails the run); every table reports `source_rows = inserted + already_present + drift` (asserted); content digests; relationship checks; sessions and one-time tokens deliberately not migrated; `is_admin` imported as 0 and former admins listed for review; crosswalk writes only to `club.identity_crosswalk` (canonical tables are read, compared before/after and unchanged); unique verified match is only PROPOSED, shared contact QUARANTINED, names never match; dry run changes nothing; partial failure rolls back and a clean rerun succeeds; a human CONFIRMED decision survives reruns; report holds no emails or password material; source checksum can be required. 12/12 pass (including the canonical-schema test, which needs `CANON_DATABASE_URL`).

## Verification evidence

Local (execution environment: this session's container, PostgreSQL 16 scratch databases; commit `ec51d19` unless stated):

| Command | Result |
|---|---|
| `pnpm build`, `pnpm typecheck` | pass |
| `pnpm test:kernel` with `TEST_DATABASE_URL` set | 1136 tests, 1136 pass, 0 fail, 0 skipped (without the variable 3 database tests skip, by design) |
| worker-app suite (`TEST_DATABASE_URL`, `CANON_DATABASE_URL`) | all pass, 0 skipped (35 earlier plus the provenance test; the canonical crosswalk test needs the canonical database) |
| `tests/node/club-*.test.mjs`, `certify-hosted.test.mjs` | 39 + 4 pass |
| `canon:check`, `traceability:check`, `journeys:check`, `migrations:verify`, `production-authorization:check`, `port-worker --check` | pass |
| `tests/e2e/club-browser.mjs` (local Chromium, J01 to J29 where applicable) | 47 checks pass |
| `tests/e2e/employee-entry-ui.mjs` | pass (run on `01dfdba`; the employee page is unchanged since) |

Exact-head CI on `ec51d19`: `conformance` (x2), `falsify`, `Vercel Preview Comments` all success. Hosted: deployment `f1f70830` SUCCESS at `ec51d19`; anonymous requests answer 401 (gate closed). Nothing else hosted was verified.

## Journey status (J01 to J30)

Hosted: **J01** (anonymous blocked) observed. All others NOT RUN on the hosted site. Local browser run (not a hosted pass): J01 J02 J03 J04 J05 J06 J07 J08 J09 J10 J11 (API and real button click) J15 J17 J18 J19 J20 J21 J22 J23 (already-revoked session; mid-session revocation is covered by the earlier local journey) J24 J25 J26 J27 J29. Database-side checks J12 J13 J14 J16 J28 J11 J24 J25 run in `certify-hosted.mjs` (rehearsed locally). J30 (cleanup) is proven by the orchestrator report. Preview authentication stands in for the identity provider everywhere; J22 uses an expired preview credential (a revoked canonical employee session is covered only in local canonical-mode tests).

## Gate scorecard

| Gate | Result | Note |
|---|---|---|
| G01 Baseline | PASS | PR, main, CI, Railway, deployment history inspected this session |
| G02 Functional completeness | PASS | confirmation end to end (server, page, tests) |
| G03 Canonical identity | PASS | tests: no second membership, number or authority; DB uniqueness |
| G04 Data integrity | PASS | transactional, concurrent, rollback, migration reconciliation |
| G05 Security | PASS (self-review) | no open critical/high; independent review still outstanding (G14) |
| G06 Credentials | PASS (local) | secure lifecycle rehearsed; not yet run against the hosted database |
| G07 Local verification | PASS | table above |
| G08 Test isolation | BLOCKED | hosted proof needs the password and private-network execution; the orchestrator implements the proof and fails closed |
| G09 Hosted deployment | PASS | `f1f70830` SUCCESS at `ec51d19`, variables unchanged |
| G10 Release verification | BLOCKED | needs the site password |
| G11 Browser verification | BLOCKED | same, plus database access for fixtures |
| G12 Regression | PASS | kernel and worker suites |
| G13 Exact-head CI | PASS | on `ec51d19`; re-check on the final head |
| G14 Review | BLOCKED | no independent reviewer has reviewed; none approved on anyone's behalf |
| G15 Integration | PASS | mergeable state clean, no conflicts; `main` has no repository protection rules |
| G16 Documentation | PASS | this record, README, FEATURE_REGISTER, MIGRATION, RAILWAY_READINESS |
| G17 Rollback | PASS (documented) | targets `25bc935f` then `c89bfd3f`; not exercised in this session |
| G18 Governance | PASS | see declaration |

## Outstanding items by class

1. **Hosted certification blockers** (G08, G10, G11): (a) the test-site password through a secure route owned by the owner, (b) a Railway-private-network execution location (the test Postgres has no public proxy and exposure was not changed), with Playwright available or the browser steps split from the database steps. Minimum executive action: authorize one such execution (for example a one-off shell on service `web`, which already holds the three variables) and run `node scripts/certify-hosted.mjs` as documented.
2. **Merge blocker**: G14, an independent review of PR #184.
3. **Production cutover blockers** (not required to merge): real identity-provider verification of the production employee path (deliberately not enabled), R2 S3 credentials, DNS and Worker retirement sequence in `CUTOVER.md`, scheduler ownership (Railway cron or Vercel, never both), backups on `Live` are parked on 29 February schedules (observed).
4. **Executive governance decisions**: which former club administrators receive grants (none made; none are imported), privacy-text approval, R2 retention (recommended: keep R2).
5. **Future**: bulk review tools, review-page filters beyond state.

## Production safety declaration

Based on this session's actions: PR #184 not merged; no production or `Live` deployment, variable or database change (Railway changes were limited to the `test` service source, pinned commit); no DNS, Cloudflare Worker or Cloudflare account change this period (Worker v42 last verified earlier in the session, not re-checked after this work); no employee grants created (the preview path creates none); no payment, settlement or customer message; no authentication, site-gate or approval control weakened; the site password was not read, changed or guessed; no credential was printed or committed. Limitation: the Cloudflare and `Live` statements rest on this session's tool calls, not on an independent audit log.
