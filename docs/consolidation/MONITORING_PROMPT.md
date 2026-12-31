# WorkersFoodClub — standing hourly heartbeat and review instructions

Owner-directed recovery mandate, 2026-12-30. This is the durable monitoring contract for the existing **WFC Copilot Review** hourly task. The actual saved automation was updated to include #220 and enterprise/business conformity; verify its enabled state and schedule directly before asserting delivery. The historical proposed text is preserved below.

- Every scheduled run produces an actual heartbeat even unchanged, partial or failed. Retrieve current GitHub main, open PRs, M05 slices, exact-head Actions, review status and actual changes. Retry a failed read once; mark PARTIAL/FAILED, disclose inaccessible source, escalate two consecutive failures.
- Maintain no more than three distinct downstream Copilot workstreams; #215 survey, #216 capability policy, #217 retired provider; #218 positioning and #219 governance remain separate; #220 is ChatGPT-authored client recovery, monitor without duplicating or self-certifying. Re-read current head and acceptance dependencies before assigning; issue only one continuation for demonstrably completed/stalled eligible work, not active/unknown work. Use the [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) work packages as requirements, issues as tracking only.
- For each changed ready PR review actual diff, exact-head tests, WFC-BPC-001 business purpose/reuse/behavior preservation, exact-head independent technical/business review (AI/automated review acceptable; human approval not mandatory), data ownership, role/financial boundaries, and remaining risks. Record business conformity separately from engineering CI and actual ruleset enforcement. No fabricated approval or rubber-stamp; identify reviewer and evidence honestly.
- Track #207/#208 and #210 capability parity, #212 isolated recovery and #213 combined candidate. Do not restart #201/#214 or duplicate existing checkout/identity/financial branches. Require actual real browser, database, staging and rollback evidence before cutover. Distinguish CI, fixture, hosted, independent and commercial evidence; failed or skipped suites remain visible.
- Report timestamp America/New_York; CHECKED/PARTIAL/FAILED; main SHA; each active PR exact SHA, draft/ready, CI status (success/fail/skipped/missing/running/action required), actual change, business gate, review verdict, blockers, actions and next owner. If no change say NO CHANGE only after verified retrieval. Do not post repetitive heartbeat comments on GitHub. Report operational drift only from authorized read-only metadata, not stale assumptions.
- No paid overage, unapproved merges, deploys, workflow dispatch/approval, cloud config, live customer data, funds, campaign, credentials or DNS. No synthetic result presented as live commercial outcome; independent release/owner approval separate. Owner 31 Dec 2026 authorizes the current remediation PR batch for merge after verified green applicable CI, review, dependency reconciliation and no live activation; later PRs follow the revised non-human review policy. Escalate material blockers. Update standing documentation and an existing relevant register when material evidence changes.

## Historical proposal (superseded for current execution)


Do not create, disable or modify any scheduled automation until the owner approves this text.

> Check WorkersFoodClub read-only and report only changes since the last check.
> 1. Backoffice draft PR: head SHA, review state, whether the exact head has passing `conformance` (and `falsify` where it applies), new comments.
> 2. Supervised UAT: any new evidence files under docs/consolidation, and whether any claim rests on CI alone.
> 3. Production gates in OPERATIONAL_GAPS.md and CERTIFICATION.md: list each as open, closed with evidence, or changed.
> 4. Drift: Railway test deployment SHA and source branch versus TEST_TRANSITION.md; Cloudflare worker `workersfoodclub` latest version versus 42 (`7535c8dd`); Vercel production deployment and whether crons run there; main branch protection state.
> 5. Security: new advisories, auth or permission changes in the diff, any exposed secret.
> Do not merge, deploy, change Railway/Cloudflare/Vercel/DNS, send email, or alter automations. Never present a green build as certification.
