# WFC-184 certification record

> **Status update after the merge (squash commit `cc03c66f`).** PR #184 was merged on the owner's explicit approval at head `bcb8b4cb`, "for integration and supervised UAT, accepting the documented provisional rollback evidence". That approval is an **owner-approved exception** to gate G14. It is not evidence that an independent review took place, and no independent human review is recorded. G17 remains **PROVISIONAL**: the rollback was exercised on the test environment, but the hosted functional check of the rolled-back candidate has not been run. Production deployment, DNS cutover, real authentication activation, live transactions and customer communications were not authorized by that approval.

**WFC-184 state (historical, unchanged by this milestone): HOSTED VERIFIED, merged on the owner's exception to G14; no independent human review of #184 is recorded.** The status of the integrated application (#185, #186) is in the next section.

## Integrated application milestone (PR #185 and PR #186): current status

> **WFC-PR186-R2 superseding status:** NOT CERTIFIED. The Request 10 evidence below is historical, applies only to `e8fe6ce`, and does not certify the R2 runtime. Independent review reproduced three authentication defects at `19e0f4db6f8e6fdefb861874cb793cd1c5731060`. R2 adds token/generation guards across asynchronous member checks, verification, logout, payment refresh and cookie restoration; generic gateway 401s require authoritative invalid-session evidence before revocation. The isolated Node regression suite exercised the unchanged page (10 failed, 3 passed) and the corrected page (13 passed). This is simulated HTTP evidence, not hosted certification. A PR-186-only GitHub Actions gate now runs the eight existing browser suites on isolated PostgreSQL with pinned Chromium; it must return exact-head results before review. The header no longer races the member-auth owner with a duplicate cookie lookup. Current main `cd36544556f89d7c380db424c3d28298b564303b` is reconciled; fresh exact-head conformance, browser/hosted verification and independent re-review are required. No production or live-data action is authorized.


**Verdict: HOSTED VERIFIED at the runtime candidate (request 10, 2026-12-29); NOT CERTIFIED: independent re-review is outstanding and hosted verification uses preview authentication.** A hosted pass is necessary, not sufficient.

| | |
|---|---|
| `main` | `cc03c66f21a9e41ba8a5ed6dcba81b50c969a9a5` (PR #184 merged on owner approval, a recorded exception to G14; no independent review of #184) |
| PR #185 head | `6dbaa5d90ca772f41b2c6eac1e9d8ffcb8297f27` (unmerged; `public/backoffice.js` unchanged since `287634a6`) |
| PR #186 runtime candidate | `e8fe6ce3237a1444e250e88d4c534a5576d468ed` (code; documentation commits after it change no runtime file) |
| Test and runner source | the same commit: `tests/e2e/*`, `scripts/certify-hosted.mjs`, `ops/certify-runner/Dockerfile` |
| Latest hosted verdict | request 10 (`e8fe6ce3`): **HOSTED VERIFIED**, all five required suites and J11 to J29 passed, cleanup `remaining 0`, `injectionObjectsRemaining 0`, digest unchanged, baseline functional rollback `HOSTED VERIFIED`, 10 services restored (`HOSTED_EVIDENCE.md`). Request 9 (`53f334dc`) had failed at 12a. |
| Open defects | none known. 12a and the two product defects found with it are fixed and hosted-verified at the candidate. |
| Independent review | `basetrustlayer` approved #185 at `9a4f2d1e` (since changed) and requested changes on #186 at `ea1aa199` (since fixed). Re-review of the current heads is requested, not given. Automated review (Codex) is separate and is not independent human approval. |
| Approved actions | none outstanding. Hosted requests 1 to 10 are spent. |
| Proposed, not approved | any further hosted run; any merge, DNS, scheduler or production change. |

### Root cause of the request 9 failure (section 12a)

12a held tab 1's club-session answer, signed tab 2 in as another member, then released the held answer, and expected tab 2 to stop. Three findings, each reproduced locally with the real server and a real browser (`tests/e2e/member-session-ordering.mjs`, timestamped trace with redacted correlation ids via `TRACE=1`):

1. **Test, not product, for the timeout.** The browser has one club cookie and applies a held response's `Set-Cookie` when the response is fulfilled. If tab 2 is established first and the held answer is released afterwards, the older cookie lands last. The product then correctly stops tab 2 and keeps tab 1; 12a only accepted the opposite result, and the line that fixed the order sat inside a `//` comment. Both outcomes are valid; the trace shows tab 2 detecting `identityChange=other` and ending its own session. 12a now asserts the contract for either order, and scenarios A and A2 force each order separately.
2. **Product defect: a dropped announcement.** A change announced while a tab was still verifying was discarded (`reconcile()` returned unless the club state was `ok`), so the tab could settle as member 1 while the cookie belonged to member 5. Fixed with an owed-reconcile flag. Scenario B fails on the previous page and passes now.
3. **Product defect: unbounded requests.** `club-session`, `club-session-check` and `club-session-end` had no timeout, and all share the serialized cookie queue, so one hung request blocked retries and every later sign-in. Each is now bounded (8 s) and the end has a declared total budget (`FoodClubAuth.budget`, 40 s: four attempts, delays 0.5, 1.5 and 4 s, plus slack). Scenarios D and E fail on the previous page.

A fourth finding concerned the end confirmation. The page treated any 401 or 404 as "session ended". Both end endpoints answer 200 `{"ok":true}` for live, ended and unknown credentials, so neither status can come from the server's own logic; a proxy 404 or a gateway 401 would have been reported as a revocation that never happened. The page now confirms only a 200 with `{"ok":true}` (a 404 or 405 on the club route falls back to the member-session endpoint, which is confirmed the same way). Scenarios F, G, H, I cover non-confirming answers, a stalled body, duplicate retry clicks and the reload limit.

### Evidence at the runtime candidate (exit status and summary line)

| Check | Exit | Summary |
|---|---|---|
| `member-session-browser` (two runs) | 0, 0 | `all 26 checks passed` |
| `member-session-ordering` (two runs) | 0, 0 | `all 10 checks passed` |
| `backoffice-stale-responses` (local, two runs) | 0, 0 | `all 9 checks passed` |
| `backoffice-stale-responses` (hosted code path, local server, synthetic fixtures as the certifier seeds them) | 0 | `(hosted): all 9 checks passed` |
| `backoffice-browser`, two runs | 0, 0 | 14 `ok` lines each |
| `backoffice-hosted-mode` | 0 | `(hosted): all 8 checks passed` |
| `club-browser` | 0 | `61 browser checks passed` |
| `employee-entry-ui` | 0 | `employee entry UI checks passed` |
| `public-experience-browser` | 0 | 8 `ok` lines, no closing count line (the suite prints none) |
| `pnpm test:kernel` | 0 | 1252 tests, 1252 pass, 0 fail |
| `certify-hosted.test.mjs` | 0 | 9 of 9 (five required suites; runner image tree loads every invoked script) |
| typecheck, `production-authorization:check`, `port-worker --check` | 0, 0, 0 | no output beyond success |

Regression sensitivity: against the previous `public/member-auth.js`, `member-session-ordering` exits 1 with 7 of 10 scenarios failing (B, D, E, F, G, H, I); A, A2 and C pass on both pages because they assert contracts both implement. Against the previous `public/backoffice.js` (`692a0c9`), `backoffice-stale-responses` fails 7 of 8 scenarios (`BACKOFFICE_STALE_RESPONSES.md`). Deadlines come from `FoodClubAuth.budget`; no assertion timeout was lengthened and no sleep added.

The local runs above use a scratch Postgres 16 with the repository's migrations and `PREVIEW_API_AUTH_SECRET` set; the hosted run is recorded in `HOSTED_EVIDENCE.md`.

### Rollback is three separate things

1. **Functional code rollback** (redeploy `web-pr185` at baseline `e90b4c44`, then the baseline certifier): proven in every hosted run so far.
2. **Database restore** (an isolated restore from a backup): not exercised; see `OPERATIONAL_GAPS.md`.
3. **Production rollback after Railway has accepted writes:** cannot be a redeploy; writes made after cutover would need reconciliation. Unproven and out of scope here.

## Earlier verdict text (superseded; kept as history)

**NOT CERTIFIED — DEFECTS OPEN.** Hosted request 7 ran for `c8aea798573fa28bbe8db40eeafcb1867840baf1` and FAILED: backoffice browser 8 of 8, remote browser and database effects passed, member-session browser 20 of 21 (section 12b, the earlier tab's member session still ACTIVE when checked; cause unproven, probably a test race); cleanup and rollback verified (`HOSTED_EVIDENCE.md`). Investigation found a test race and a real defect (a lost session-end request); both are fixed in candidate `1ba7eb6aab67e90cb5184154c82bcd01ade31759` (local and exact-head CI green); hosted request 8 was approved and run for that candidate and FAILED on two certifier defects (the remote-browser closing marker and the J16 account count, which ignored members sj10 and sj11); the member-session suite passed 25 of 25, cleanup left zero synthetic or injection objects with non-synthetic digests unchanged, and the rollback was functionally verified at `e90b4c44` (`HOSTED_EVIDENCE.md`). The two certifier defects are fixed in candidate `53f334dc17d4dafbbe0eb5d14cfe3bbc4a9cc517` (local and exact-head CI green); hosted request 9 then ran for that candidate and FAILED in one application journey: member-session section 12a timed out (8 s) on code that passed it in request 8; remote browser, backoffice 8 of 8, all 15 database checks, cleanup (zero synthetic and injection objects, digests unchanged) and the functional rollback all passed (`HOSTED_EVIDENCE.md`). Separately, the reviewer's stale-response finding in #185 is fixed in `6dbaa5d9` and merged into #186 (`9896d646`) with a real-browser regression suite that fails 7 of 8 scenarios on the old page; re-review requested. The independent reviewer (`basetrustlayer`) approved PR #185 at `9a4f2d1e` and requested changes on PR #186 at `ea1aa199` with three reproduced P2 findings (account-switch cookie race, vacuous required-variable preflight, understated containment description). Fixes (and the one-identity-per-profile change requested afterwards) are in `c8aea798573fa28bbe8db40eeafcb1867840baf1`; the findings stay open until the reviewer confirms them, and passing tests do not close them. The hosted verification of `c0b28891` (request 6) does not cover the changed session code: a new hosted run for `c8aea798573fa28bbe8db40eeafcb1867840baf1` is prepared (`HOSTED_EVIDENCE.md`, request 7) and not approved. Owner-only items are unchanged.

## Superseding enterprise recovery gate — 2026-12-30

The owner-directed [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) defines combined E1–E9 acceptance. Historical #184/#185/#186 evidence remains exact-candidate-specific, not certification of current main or the enterprise. #186 was merged at `21c081f9`; #214 followed, main observed `bfe8a032e366fd3fef645fc5fddce7d45aab8f8d`. Recovery #220 at `0be642b8b5fa83853a686fe00a7f62ffd648ceef`: exact-head constitutional conformance and Production Access v2 PASS; PR186-only SKIPPED; [Chromium fixture FAIL 0/4](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52878365566), all timed out before the substantive journeys waiting for the initial catalog CTA. No full hosted run or independent review of #220. Fix, rerun exact-head fixture, integrate reviewed procurement, identity, catalog/cart/settlement work and certify the single frozen combined candidate against the real browser and isolated database. Capture negative and recovery scenarios, actual rollback, business conformity approval and separate commercial verdict. **NOT CERTIFIED / NO CUTOVER.**

## Reconciled #199 post-merge evidence (verified 2026-12-30)

PR #186 merged into main as `21c081f9b1cdb31cd7add57001259f44207e74c9` at head `bd1b7188b4da844948b4531ec4cb2ff113b78930`; GitHub records APPROVED at that exact head by a separate reviewer after earlier CHANGES_REQUESTED. Direct exact-head runs: [conformance](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52646403503), [isolated browser regression](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52646403626), [enrollment](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52646403494), [Production Access v2](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52646403484), all completed successfully. This supersedes the historical outstanding-review statement only for that #186 head. **Not hosted certified on merged R2**: Request 10 at `e8fe6ce` was an earlier runtime; #220 and eventual combined candidate require their own evidence. #196 and #197 merged; none of those merges authorizes live data migration or deployment. Recovered from historical documentation PR #199 at `f412642372402aa3db5071888d0addc302e96a02`; its substantive corrections are now in this record and master register 01. No separate documentation branch is needed.
