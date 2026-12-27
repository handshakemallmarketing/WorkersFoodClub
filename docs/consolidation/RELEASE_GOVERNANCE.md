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
