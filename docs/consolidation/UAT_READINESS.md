# Supervised UAT readiness

Evidence is reported per environment. Only "local" is new in this milestone.

| Area | Local | CI | Hosted (Railway test) | Production |
|---|---|---|---|---|
| Member-only access, employee without membership | club-employee tests, backoffice test 5 | conformance on PR | Run 3 of #184 (see HOSTED_EVIDENCE.md): runtime `37853561`, see "SHA attribution" | not run |
| Catalog / broadcast / support allow and deny | existing tests; backoffice tests 2, 3 | same | partly (catalog) | not run |
| Owner protections, self-action safeguards | existing authority tests | same | not re-run | not run |
| Session expiry, revocation | club tests (live checks) | same | not re-run | not run |
| Crosswalk confirm, conflict, replay, concurrency | club-crosswalk tests | same | Run 3 | not run |
| Public and member journeys | `tests/e2e/club-browser.mjs` | not in CI | Run 3 remote suite | not run |
| Backoffice search / relationship visibility by permission | backoffice tests + browser script | PR checks (`conformance` green on `f2202c9`) | HOSTED VERIFIED at `e90b4c44` only (preview auth; API checks; UI page local only). Later runtime changes (authority and read-model fixes) are local and CI evidence until re-run; see HOSTED_EVIDENCE.md | not run |
| Migration repeatability, rollback, identity preservation | migrations:verify, MIGRATION.md | same | Run 3 | not run |
| Synthetic cleanup | scratch DB dropped by harness | n/a | Run 3 `remaining: 0` | n/a |

Remaining prerequisite for hosted evidence of the corrected backoffice: re-pin the temporary `web-pr185` service to the final head and run the existing certifier once more (request in HOSTED_EVIDENCE.md). The Railway `web` service must not be repointed during UAT (see TEST_TRANSITION.md). A green build or a 401 from the site gate is not evidence that browser journeys pass.

## SHA attribution

| Item | SHA | What it is |
|---|---|---|
| Runtime exercised by #184 hosted run 3 | `37853561c62103b010e789ed062a8c9f6bd428ae` | The commit deployed to the Railway `test` `web` service during the run (deployment `c3e27a72`). |
| Runner source for run 3 | `4e419a76efdeb78a5511ffcf1f2f2f5c0927c707` | Differs from the runtime commit in `scripts/certify-hosted.mjs`, `ops/` and tests only. |
| Head the owner approved | `bcb8b4cbdf5738a0dfef2cefe0d8da58c92706ea` | Adds only documentation, the certifier and its test, and the runner image file relative to `37853561` (6 files, no file under `api`, `lib`, `server`, `worker-app`, `public`, `packages`, `vercel.json`). It was **not** itself exercised by a runner; the claim "run 3 at `bcb8b4cb`" was wrong. |
| Squash commit on `main` | `cc03c66f21a9e41ba8a5ed6dcba81b50c969a9a5` | Same runtime tree as `bcb8b4cb` (no differences under those paths). Not exercised by a runner as its own commit. |
| `web` in Railway `test` now | deployment `4feef567`, `bcb8b4cb` | Redeployed after the evidence commits; not re-run through the certifier. |
| Backoffice runtime exercised | `e90b4c446b5cdb4bf4fafecc39b66aa7bc82fe7b` | Temporary service `web-pr185`, deployment `fa7cfa53`, one run. Later commits on the PR branch change runtime files (`lib/backoffice.js`, `public/backoffice.js`) and are **not** hosted-verified. |

Equal runtime trees support the statement that the code was exercised, but the exercised commit is `37853561`, and the record must say so.

## Evidence levels used in this milestone

| Level | Meaning here |
|---|---|
| Mocked | A fake principal or injected `sql`; proves a decision rule only. |
| Preview | HMAC preview tokens in `APP_ENV=preview`; proves the permission shape, not the identity provider. |
| Canonical session | Real tables and live grant checks with a bound principal; the OIDC verifier is replaced by a test stand-in. |
| Real provider | A real OIDC login on the production path. **Not run for any backoffice check.** |

## Enterprise UAT extension — 2026-12-30

Full M05 supervised UAT criteria are E2–E8 in [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md): public→canonical onboarding→member workspace→catalog/basket→simulated settlement→qualified demand→staff inventory/fulfillment→acceptance/exception/repeat, at least two real isolated member sessions and separate scoped employee. Assert durable DB state, security, quantity/money/evidence conservation, failure/recovery and old-view parity. Require mobile and desktop, direct routes, cross-member denials, stale auth and compatibility/account linking. #220 fixture Chromium failed 0/4 at initial CTA wait; no user journey executed successfully in that run. Do not equate the fixture with hosted real-server proof. The updated full candidate has not been hosted certified.
