# Independent review package: PR #185 and PR #186

## Handoff state (current; earlier states are in the sections below)

| | PR #185 | PR #186 |
|---|---|---|
| Branch / base | `feat/backoffice-foundation` into `main` (`cc03c66f`, which already contains #184) | `feat/integrated-public-experience` into `feat/backoffice-foundation` (stacked) |
| Head to review | `6dbaa5d90ca772f41b2c6eac1e9d8ffcb8297f27` | runtime candidate `e8fe6ce3237a1444e250e88d4c534a5576d468ed`, plus documentation commits after it |
| Review history | `basetrustlayer` APPROVED at `9a4f2d1e` ("no actionable findings"); code changed afterwards (`692a0c9a`, `287634a6`), so that approval does not cover the current head | `basetrustlayer` CHANGES_REQUESTED at `ea1aa199` (three P2); fixed across later commits; findings stay open until the reviewer confirms |
| Re-review | requested from `basetrustlayer` on the current head; not yet given | requested on the current head after #185; not yet given |
| Automated review | Codex left three inline comments at `9a4f2d1e`, resolved at `692a0c9a`; automated review is not independent human approval | none recorded at the candidate |
| Hosted | the backoffice foundation was verified at `e90b4c44` (an ancestor) | **not hosted-verified at the candidate.** Request 9 (`53f334dc`) failed at member-session 12a; request 10 is proposed and not approved |
| State | draft or unmerged | draft, unmerged |

Review order: #185 first. #186 is reviewed on that foundation. After a separately authorized #185 merge, #186 is retargeted to `main` and its diff, checks and the certification's applicability are reassessed. No merge is authorized by anything here.

What changed for review since the earlier handoff: `public/member-auth.js` (bounded requests, a declared retry budget, end confirmed only by the server's own 200 `{"ok":true}`, one end per credential at a time, a lost-announcement fix), the 12a test, `tests/e2e/member-session-ordering.mjs`, the hosted backoffice stale-response suite, and the certifier's fifth required suite. Start with the member-auth diff and `SESSION_TRANSITIONS.md`.

Automated review: the Codex GitHub integration left three inline comments on #185 (`public/backoffice.js`: wire the page into the sign-in lifecycle (P1); show an audit-load failure instead of "No administrative events recorded" (P2); show each grant's target scope (P2)). They are automated suggestions, not human review, and the human reviewer reported no actionable findings at the earlier head. All three were reproduced and fixed (table below); the review history on #185 is preserved (no force-push, no dismissal), and a renewed review is requested.

**The failing status on both PRs is `Vercel: Deployment was blocked`** (the still-installed Vercel GitHub App; not a workflow, not required; see `LEGACY_VERCEL.md`). Every GitHub Actions check is green at the candidate.

## Findings of the review of #186 and their resolution (candidate `c8aea798573fa28bbe8db40eeafcb1867840baf1`)

| Finding | Fix | Regression evidence | Files | Kind |
|---|---|---|---|---|
| 1. A stale `/api/club-session` response applies Set-Cookie after an account switch and its cleanup clears the newer account's cookie while the UI keeps `club === 'ok'` | Cookie-mutating requests run one at a time; a superseded request is aborted and its cleanup is queued behind it and names its own member session; the server scopes a bearer-named end to that member session and never clears another account's cookie; the bridge re-validates the member session in its transaction; `POST /api/club-session-check` reports whether the cookie belongs to this member session, the page reports `ok` only on that answer, and re-checks when the window returns | `tests/node/club-session-race.test.mjs` (5; 3 fail on the old server); `tests/e2e/member-session-browser.mjs` section 11a-11e (real browser, held responses; 11a fails on the old client: "the cookie signs someone in", B's cookie is gone) | `public/member-auth.js`, `worker-app/bridge.mjs`, `worker-app/mount.mjs`; design in `SESSION_TRANSITIONS.md` | runtime |
| 2. The required-variable preflight passes with an empty list (`{present: 0}`) | `parseRequiredNames` rejects absent, empty, whitespace-only and malformed lists before any API call, never echoes an offending entry, de-duplicates and sorts; the OIDC identity names (`OIDC_AUDIENCE`, `OIDC_ISSUER`, `OIDC_JWKS_URI`) are a baseline in code that a caller cannot omit; read-only; names only | `tests/node/railway-release-control.test.mjs` (empty list, malformed names, baseline, complete configuration, command-line refusal, no mutation) | `scripts/railway-release-control.mjs` | release-control script |
| 3. The containment workflow says an empty candidate only writes OFF | Input description and step name state that a run always redeploys: with no SHA it selects the commit running now and redeploys that exact commit after durable OFF; docs and a test keep the wording true of the code; behaviour unchanged | the same test file (the wording, and the behaviour the wording describes) | `.github/workflows/railway-production-access-containment.yml`, `RELEASE_CONTROL_RAILWAY.md` | workflow description and docs; no logic change |
| Privacy page against the implementation (requested with the fixes) | The cookie list includes the staff cookie `emp_session` and, on a test copy, `wfc_site_gate`; audit entries are attributed to the employee identifier, not an email address; photo storage is stated from the deployment's own storage configuration (none configured says so; R2, Railway and other S3 endpoints are named only from the endpoint); retention wording says when the cleanup actually runs (on the next admin action or sign-in, no schedule); page date 28 December 2026 | `tests/node/privacy-state.test.mjs` (8, four new) | `worker-app/tools/port-worker.mjs`, generated `worker-app/worker.mjs`, `PRIVACY_WORDING.md` | runtime (page text); operator and legal review still open |

**Not changed:** PR #185's code; the Cloudflare Worker (production today) and its privacy page; no hosting decision reopened (Railway and Cloudflare are the architecture, Vercel stays disconnected).

**Stated limits of finding 1:** one browser profile has one club cookie, so two tabs signed in as different members take turns; the server cannot refuse a late Set-Cookie, so it makes the result harmless (a club session of an ended member session is refused) and the page reconciles. Details in `SESSION_TRANSITIONS.md`.

**Required hosted revalidation:** request 7 in `HOSTED_EVIDENCE.md`, for exactly `c8aea798573fa28bbe8db40eeafcb1867840baf1`, awaiting approval.

## Automated review of #185 (Codex, three inline comments at `9a4f2d1e`): resolution at `692a0c9a481b5c86bfcf4692e9677a4946f0d170`

| Finding | Verdict | Fix | Regression evidence | File | Final SHA |
|---|---|---|---|---|---|
| P1: the page is not wired into the sign-in lifecycle (no sign-in control, no reaction to `foodclub:auth-state`) | Valid. Reproduced: the page had no `#auth-chip` | Sign-in chip and dialog on the page; the page reloads its data on every auth-state change and withdraws content on sign-out or failure; a stale-response guard | `tests/e2e/backoffice-browser.mjs`: sign in through the chip, then continue as guest | `public/backoffice.html`, `public/backoffice.js` | `692a0c9a` |
| P2: an audit-load failure reads as "No administrative events recorded." | Valid. Reproduced: with the handling reverted the test times out | A failed audit read shows an alert that says the timeline could not be loaded; an empty history stays distinct | the same suite: audit route answered 503, alert shown, "No administrative events recorded" count 0 | `public/backoffice.js` | `692a0c9a` |
| P2: authority grants do not show their target scope | Valid. Reproduced: without the column the scope text is absent | A `Scope` column (`GLOBAL` or `TARGET:<prefix>`) from the existing read model | the same suite: grants `TARGET:catalog/` and `GLOBAL` asserted | `public/backoffice.js` | `692a0c9a` |

Checks at `692a0c9a`: `backoffice.test.mjs` and `backoffice-authority.test.mjs` 25/25; `backoffice-browser.mjs` 14 checks.

## One active member identity per browser profile (requested before hosted request 7; code `3b8b9d30`)

The window no longer takes the shared club cookie back on focus. It detects an identity change (focus or an announcement from another tab), stops the affected account actions, ends its own member session, says why, and only an explicit sign-in switches. Details and stated limits: `SESSION_TRANSITIONS.md`. Evidence: `club-session-race.test.mjs` (5), `member-session-browser.mjs` sections 11 and 12 (the earlier client fails 11a), `club-browser.mjs` 61 of 61 checks. `club-browser` teardown was also made deterministic: the earlier "terminating connection due to administrator command" after the summary line was the scratch database being dropped WITH (FORCE) while pools were still closing; no check was affected, and the run now asserts the expected 61 checks and waits for the connections to close before dropping.

## Order
1. PR #185 (`feat/backoffice-foundation` into `main`): backoffice foundation, authority fixes, renewal race fix, restore verification, certifier digests, governance docs.
2. PR #186 (`feat/integrated-public-experience`, stacked on #185): public experience, member-session bridge and coherent logout, Railway-native routes, jobs and release control, failure injection, privacy by deployment, hosted certification tooling.
After #185 merges: retarget #186 to `main`, reconcile, rerun the required checks, and decide whether the merged result needs a repeated hosted run. Certification of one commit does not transfer to another.

## What to read first (highest risk)
- `worker-app/mount.mjs`, `worker-app/bridge.mjs`: logout fails closed (503 `LOGOUT_NOT_COMPLETED`, state kept for retry); employee access is a separate cookie and table.
- `lib/backoffice.js`: grant validity, target scopes, privacy, one search row per person, truncation.
- `scripts/railway-release-control.mjs`, `config/release-targets.json`, the two Railway workflows: target pinned to a reviewed file and checked against the Railway API; deployment proof by correlation; containment only when observed closed; no path writes ON or the authorized SHA.
- `scripts/failure-injection.mjs`, `docs/consolidation/FAILURE_INJECTION.md`: the exact DDL, run-label scope, wall-clock expiry, run-lock exclusivity, bounded waits, exact-label cleanup.
- `scripts/certify-hosted.mjs`, `ops/certify-runner/*`: isolation proof, exclusivity, cleanup, snapshots.
- `worker-app/tools/port-worker.mjs` (and generated `worker-app/worker.mjs`, checked by `--check`): privacy wording computed from the deployment's own configuration.

## Repeatable checks
`pnpm install --frozen-lockfile`; `pnpm run test:kernel` (needs PostgreSQL 16 and `TEST_DATABASE_URL`); `node tests/e2e/member-session-browser.mjs`, `club-browser.mjs`, `public-experience-browser.mjs`, `backoffice-browser.mjs`; `node worker-app/tools/port-worker.mjs --check`; `pnpm run production-authorization:check`; `pnpm run typecheck`. The CI checks are `conformance` (x2), `falsify`, `enrollment-contract`. The `Vercel` status is a retired integration and not a gate.

## Not covered by any of this
Production OIDC, real email, payments, R2, backup and isolated restore, scheduler activation, final migration reconciliation, privacy and operator approval, DNS cutover, Worker retirement, the `main` ruleset (owner applies it per `RELEASE_GOVERNANCE.md`), and an independent reviewer (owner names one).

Member-session authentication in preview (fix for the hosted request 5 defect): `MEMBER_SESSION_AUTH.md`. Hosted request 6 package: `HOSTED_EVIDENCE.md`.

## Hosted coverage added before request 7 (code `c8aea798573fa28bbe8db40eeafcb1867840baf1`)

The first request 7 draft (for `3b8b9d30`) was not run because the certifier never opened the backoffice page. Added: a hosted mode of `backoffice-browser.mjs` (eight checks, simulated audit failure labelled as such), run-labelled fixtures and cleanup, a completeness gate that rejects a suite that exits 0 without its closing line, a missing or unknown suite or a wrong count, the script in the runner image (image-tree test), and a local rehearsal (`tests/e2e/backoffice-hosted-mode.mjs`). Falsified: with the `Scope` column removed the hosted-mode journey fails; with the old Dockerfile the image test fails.

## Hosted request 7 result (candidate `c8aea798573fa28bbe8db40eeafcb1867840baf1`)

FAILED (hosted evidence, preview authentication). The new hosted backoffice journey passed 8 of 8 (the audit-error check is a simulated API failure against the hosted UI). Member-session browser: 20 of 21, failing section 12b (assertion that the stopped tab's member session is REVOKED, read once right after the tab reports the change). Remote browser, release verifier and database effects (J11-J29) passed; cleanup `remaining: 0`, injection objects 0, non-synthetic rows unchanged; `web-pr185` restored to `e90b4c44`; runner deleted. Documentation head `a47fe811` is not the tested SHA. Details and analysis: `HOSTED_EVIDENCE.md`.

## After hosted request 7: session-end fix (candidate `1ba7eb6aab67e90cb5184154c82bcd01ade31759`)

The code under review changed in `public/member-auth.js` (the old tab's session end is queued, retried with a bound, reported in `data-session-end`, with one explicit retry), `scripts/certify-hosted.mjs` (the runner proves its own commit) and the member-session browser suite (section 13; 25 checks hosted). Reviewers should read `SESSION_TRANSITIONS.md` ("Ending the old session") and the investigation in `HOSTED_EVIDENCE.md`. Hosted request 8 ran and failed on two certifier defects (see "Hosted request 8 outcome" below).

## Hosted request 8 outcome

Hosted request 8 ran for `1ba7eb6aab67e90cb5184154c82bcd01ade31759` and FAILED on two certifier defects, not product defects: the remote-browser suite's closing line is not matched by the certifier's marker, and check J16 miscounts accounts for members `sj10` and `sj11`. The member-session suite passed 25 of 25, cleanup left zero synthetic and zero injection objects with non-synthetic digests unchanged, and the rollback to `e90b4c44` was verified by a functional baseline run. Details and the simulated-versus-injected fault split are in `HOSTED_EVIDENCE.md`. The reviewed code is unchanged since the candidate; the certifier fixes are in candidate `53f334dc17d4dafbbe0eb5d14cfe3bbc4a9cc517` (only `scripts/certify-hosted.mjs` and its test changed) and hosted request 9 is prepared and not approved. Independent re-review by `basetrustlayer` is still required before merge.

## Stale responses in the backoffice page (#185 finding) and hosted request 9

`public/backoffice.js` now guards every read (lists, details, search, relationships, audit) with authentication and view generations, aborts superseded requests and clears protected state first on sign-out or identity change. Regression suite `tests/e2e/backoffice-stale-responses.mjs` holds real server answers across sign-out, account switching and newer selections; failing-before and passing-after output is in `BACKOFFICE_STALE_RESPONSES.md`. #186 carries the fix in `9896d646`. Hosted request 9 (`53f334dc`) failed at member-session section 12a (unexplained, see `HOSTED_EVIDENCE.md`); request 10 is not approved. Re-review of both PRs is requested from `basetrustlayer`; it remains required before merge.
