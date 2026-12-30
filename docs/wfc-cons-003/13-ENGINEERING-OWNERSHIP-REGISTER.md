# Engineering ownership register

This register reconciles PR #191's historical ownership observations against GitHub main `21c081f9`. Workstream boundaries are recommendations for coordination; they do not assign personal authority, certify infrastructure, or authorize deployment. Keep session identifiers and detailed credential reach in private operational records, not public Git history.

| Workstream | Recorded responsibility | Current status / dependencies |
|---|---|---|
| Integrated application and backoffice | Application engineering | #185 and #186 merged; #186 exact-head CI, browser gate and independent approval recorded. Fresh hosted evidence for the changed runtime remains required. |
| Payment evidence | Application engineering | #189 open, migration 041; review remediation and fresh CI; no live migration. |
| Credit allocation | Application engineering + owner policy decision | #194 draft stacked on #189; repayment rule unratified; no live use. |
| Legacy payment evidence | Application engineering | #163 superseded in part by #189 and #194; retain until residual obligations and disposition are confirmed. |
| Survey source | Acquisition engineering | #193 merged recovered source; deployed Worker not reconciled by merge; campaign/consent and backup authorization separate. |
| Railway web and certification | Application engineering prepares; owner authorizes hosted exercises | Test service identity and rollback evidence must be checked for each candidate. |
| Backup/watchdog and Live infrastructure | Infrastructure operations | See report 07 and register 08; unresolved backup/watchdog, trigger ownership and restore evidence. |
| Credential remediation | Owner decision and private authorized operator | No rotation authorized. |
| Disaster recovery | Owner decision and infrastructure operations | No restore authorized by this register. |
| Legacy Cloudflare club Worker | Infrastructure operations | Version 42 last recorded; no cutover authorized. |
| Unrelated account resources | Outside WFC | Excluded. |

Before touching a branch, read its current head and check open PRs; use an expected-SHA lease, no force push, and avoid duplicating concurrent contributors' work. Record evidence and ownership changes here. Repository merge is independent of infrastructure deployment and policy approval.
