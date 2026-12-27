# Supervised UAT readiness

Evidence is reported per environment. Only "local" is new in this milestone.

| Area | Local | CI | Hosted (Railway test) | Production |
|---|---|---|---|---|
| Member-only access, employee without membership | club-employee tests, backoffice test 5 | conformance on PR | Run 3 of #184 (see HOSTED_EVIDENCE.md), prior SHA `bcb8b4cb` | not run |
| Catalog / broadcast / support allow and deny | existing tests; backoffice tests 2, 3 | same | partly (catalog) | not run |
| Owner protections, self-action safeguards | existing authority tests | same | not re-run | not run |
| Session expiry, revocation | club tests (live checks) | same | not re-run | not run |
| Crosswalk confirm, conflict, replay, concurrency | club-crosswalk tests | same | Run 3 | not run |
| Public and member journeys | `tests/e2e/club-browser.mjs` | not in CI | Run 3 remote suite | not run |
| Backoffice search / relationship visibility by permission | backoffice tests + browser script | PR checks (`conformance` green on `f2202c9`) | **HOSTED VERIFIED at `e90b4c44`** (API permission checks; UI page local only), see HOSTED_EVIDENCE.md | not run |
| Migration repeatability, rollback, identity preservation | migrations:verify, MIGRATION.md | same | Run 3 | not run |
| Synthetic cleanup | scratch DB dropped by harness | n/a | Run 3 `remaining: 0` | n/a |

Remaining prerequisite for hosted backoffice evidence: a deployment of this branch to an isolated environment plus a temporary certification runner (`scripts/certify-hosted.mjs`, `ops/certify-runner`). The Railway test service must not be repointed during UAT (see TEST_TRANSITION.md), so this needs a separate approval. A green build or a 401 from the site gate is not evidence that browser journeys pass.
