# Release governance for `main` (recommendation only; nothing was applied)

## Observed state (read-only inspection, this session)

- `main` = `b1b252af6acae213a7b2e33beac5564662ced000`, `protected: false`.
- Branch protection endpoint: 404 "Branch not protected". Repository rulesets: 0. No CODEOWNERS file.
- Merge, squash and rebase are all enabled; `delete_branch_on_merge` is off.
- The token used by this session has admin permission. No setting was changed.

## Does the absence of protection prevent the intended governance?

Yes. With no rule on `main`, anyone with write access can push to `main` directly or merge PR #184 without a passing check, without any approval, with unresolved review threads, and after force-pushing over history. The project's intended controls (CI must pass, an independent person approves, findings are resolved, stale approvals do not carry over) are conventions today, not enforced. Until a rule exists, "independently approved" can only be shown by evidence in the PR, not guaranteed by the platform.

## Recommended ruleset (for executive authorization; apply as a repository ruleset on `main`)

| Control | Setting |
|---|---|
| Pull request required | yes; direct pushes to `main` blocked |
| Required approvals | at least 1, from someone other than the last pusher; "require approval of the most recent reviewable push" on |
| Dismiss stale approvals | on, when new commits are pushed |
| Code owner review | on, after adding `.github/CODEOWNERS` covering `api/`, `lib/`, `server/`, `worker-app/`, `packages/durability/sql/`, `scripts/`, `docs/consolidation/` |
| Required status checks | `conformance`, `falsify` (both must pass on the exact head); branch must be up to date before merge |
| Conversation resolution | required (all review threads resolved) |
| Force pushes | blocked |
| Branch deletion | blocked |
| Bypass list | empty, or a named owner role that is audited |
| Merge method | squash only (matches the single-commit-per-change history) |
| Deployment | no automatic production deployment from `main` (unchanged; `Live` stays manual and exact-release) |

Enable these in the repository's rulesets page. Suggested order: create the ruleset in "evaluate" mode first, confirm that `conformance` and `falsify` appear as selectable checks, then switch to "active".

## Needed from the owner

One decision: authorize applying the ruleset above (or tell us which settings to change). An independent human reviewer must also be named, because the ruleset cannot approve a PR on anyone's behalf.

## Main protection status (verified 2026-12-27): NOT ACTIVE

Read back from GitHub: `main` is unprotected (`protected:false`), `rulesets` returns 0, `rules/branches/main` returns 0. The `main` head is `cc03c66f`.

**Why the first proposal was wrong.** The earlier proposal required one approval plus approval of the latest push by someone other than the pusher. Dropping last-push approval alone does not fix that for a sole author: GitHub never lets an author approve their own pull request, so any rule that requires one approval still has no qualifying approver until a second eligible account exists. The proposal was withdrawn as the interim configuration and kept only as configuration B.

**Why nothing was applied.** This session can read rulesets but cannot write them: `POST /repos/handshakemallmarketing/WorkersFoodClub/rulesets` returned HTTP 403, "Write access to this GitHub API path is not permitted through this proxy". The owner has admin rights on the repository, so the owner (or a session with that path allowed) can apply it with one command. No other endpoint was tried to get around the refusal.

Check contexts as they exist: the `conformance` job (workflow `constitutional-conformance`, `on: [push, pull_request]`, no path filter, GitHub Actions app id 15368) runs on every pull request and every push. `falsify` (job of `Production Access v2 CI`) is path-filtered, so it is not required (below).

### Configuration A: achievable interim protection (no mandatory review count)
File: `docs/consolidation/main-ruleset.interim.json`. Pull request required (0 required approvals), `conformance` required from the GitHub Actions app, force pushes blocked, deletion blocked, no bypass actors. A sole author can still merge once `conformance` is green. This is a merge-hygiene control, not independent review; it must not be described as such.

Apply, then verify by reading back:
```
gh api -X POST repos/handshakemallmarketing/WorkersFoodClub/rulesets --input docs/consolidation/main-ruleset.interim.json
gh api repos/handshakemallmarketing/WorkersFoodClub/rulesets
gh api repos/handshakemallmarketing/WorkersFoodClub/rules/branches/main
```
Protection counts as active only when the second and third commands list the four rule types (`deletion`, `non_fast_forward`, `pull_request`, `required_status_checks`) and `bypass_actors` is empty.

Without the command line: GitHub, repository Settings, Rules, Rulesets, New branch ruleset, import `main-ruleset.interim.json`, set enforcement to Active, save, then reopen the ruleset and confirm the four rules and an empty bypass list. The reviewer selection stays open: nothing here names or invites anyone, and no change is made by Claude.

Effect to expect: the owner can no longer push straight to `main`; every change goes through a pull request with a green `conformance`. No workflow in this repository pushes to `main` (checked: no `git push`, no `contents: write`), so none is broken by it.

### Configuration B: stronger protection once an independent reviewer exists
File: `docs/consolidation/main-ruleset.stronger.json`. Adds one required approval, dismissal of stale approvals, approval of the latest push by someone other than its author, and resolved review threads. Apply it (update the existing ruleset instead of creating a second) only after a second GitHub account with write access exists and has agreed to review. Until then it would block every merge.

### `falsify`
Kept conditional. It runs only for the paths its workflow lists, and requiring a path-filtered check blocks pull requests that never trigger it. If it should become required, add an always-running wrapper job that runs the same tests when the paths match and reports "not applicable" otherwise; that is a separate change to `production-access-v2-ci.yml` and is not part of this one. Records must not say `falsify` passed on a commit where it did not run.

### Record of governance claims
| Item | State |
|---|---|
| G14 independent human approval | Owner-approved exception for the #184 merge. It is not proof that an independent review took place. |
| G17 rollback | PROVISIONAL until the documented functional rollback scenario is exercised against restored data. |
| Main protection | NOT ACTIVE (this section). |

## Owner-mandated business and enterprise release gate (2026-12-30)

[WFC-BPC-001](../governance/BUSINESS_PLAN_CONFORMITY.md) is mandatory for every PR including docs, alongside engineering checks; use its exact-head/body-fresh evidence and documented technical/business review; the native candidate requires zero human approvals. #219 remains a governance bootstrap candidate; do not state that the check/ruleset is enforcing main until merge, administrator activation, read-back and falsification. The [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) E1–E9 gates prevent a policy/operational downgrade or live domain move despite green CI. Preserve exact candidate release approval, deferred policy boundaries and Railway containment when retiring Vercel remnants. No bypass or self-certification.

## Superseding owner direction — 31 December 2026

Human approval is not a mandatory PR merge gate. The earlier configuration B and recommendations for one human approval, latest-push approval and code-owner approval are historical and superseded. Apply the revised business-conformity ruleset only after its check exists on main, preserving required checks, resolved conversations, no direct/force pushes or deletion, and no bypass. Continue actual technical and business review (AI or automated independent review is acceptable); report real review evidence and unresolved defects. Live release approval and E1–E9 certification are unchanged. Do not claim native enforcement without administrator read-back.
