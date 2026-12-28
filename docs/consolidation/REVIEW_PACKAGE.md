# Independent review package: PR #185 and PR #186

Status: **no independent reviewer has approved either PR.** The author's own checks are listed here so a reviewer can repeat them, not so they count as review. Nothing is merged; production is unchanged.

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
