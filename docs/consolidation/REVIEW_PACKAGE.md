# Independent review package: PR #185 and PR #186

## Handoff state (2026-12-28)

| | PR #185 | PR #186 |
|---|---|---|
| Branch / base | `feat/backoffice-foundation` into `main` | `feat/integrated-public-experience` into `feat/backoffice-foundation` (stacked) |
| Head | `9a4f2d1e47e5fe6e5f497e89aaf112999088a551` | `9b2586c9f01fccce97d4f14f012ad72fe4430d82` (documentation only over the tested `c0b2889137db46c24a35ebde50ab8ba0632d2f56`) |
| Size | 10 commits, 27 files, +1562 / -9 | 19 commits, 85 files, +2461 / -234 (includes #185's changes until #185 merges) |
| State | draft, unmerged | draft, unmerged |
| Exact-head CI | `conformance` x2 and `enrollment-contract` success; `falsify` is path-filtered and does not apply | `conformance` x2, `falsify`, `enrollment-contract` success |
| Hosted | not hosted-verified at this head (hosted-verified earlier at `e90b4c44`, an ancestor, preview authentication) | HOSTED VERIFIED at `c0b28891` (request 6), cleanup and rollback verified |
| Independent review | none | none |

**The one failing status on both PRs is `Vercel: Deployment was blocked`.** It is posted by the Vercel GitHub App, which is still installed on the repository although the owner disconnected and retired Vercel (`LEGACY_VERCEL.md`). It is not a workflow, not a required check, and nothing in this repository can clear it: the repository holds no Vercel configuration (`vercel.json` was deleted) and the session makes no Vercel calls by direction. Owner action, if wanted: uninstall or suspend the Vercel GitHub App for this repository. Every GitHub Actions check is green at both heads. The `Vercel Preview Comments` check is the same app's informational check and passes.

**History a reviewer should know (failures were real and are recorded, not hidden):** hosted request 4 stopped before any write (runner image lacked two files; fixed in #186 with a test); hosted request 5 FAILED on one defect (preview authentication refused the member session on `/api/member-orders` and `/api/member-notifications`, and the page read every 401 as "session ended"); the fix and its regressions are in `c0b28891` (`MEMBER_SESSION_AUTH.md`); request 6 then passed. Evidence per run is in `HOSTED_EVIDENCE.md`.

## What an independent reviewer is asked to decide
1. Is the authority model right? Employee, operator and member credentials are separate; a member session never satisfies an employee scope; preview accepts the member session only for `member:orders.read` and `member:notifications.read` (`lib/application-auth.js`).
2. Is the logout fail-closed behaviour and the client's 401 handling (`public/member-auth.js`) acceptable?
3. Are the Railway release controls and failure-injection DDL safe to run again against the shared test database?
4. Anything that should block merge. Reviewer approval is a GitHub review by a person other than the author; the author's checks below do not count.

## Reviewer requirements
The owner names the reviewer; nobody has been invited (no account was specified). The reviewer needs read access to the repository, and for the optional repeat of hosted checks, owner-granted access to the Railway test environment (never Live). Nothing here needs production access.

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
