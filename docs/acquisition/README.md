# Customer acquisition intelligence (WFC-CAI)

Track B of the WorkersFoodClub programme. Track A (WFC-M4: engineering integrity and operational readiness) runs in parallel in PRs #185 and #186; nothing here depends on or changes them.

Status: **WFC-CAI-001A audit delivered for owner review. No capability is implemented, deployed or certified.** No live message, airtime, payment, supplier contact or production change was made.

| Document | Content |
|---|---|
| `CAI-001A-AUDIT.md` | Current-state architecture, repository inventory, live-survey findings, existing question mapping, workflow diagram |
| `TRACEABILITY.md` | 48 requirements classified and traced to the mandate and WFC-BP-002 |
| `DESIGN.md` | Proposed database and API changes, M4 dependency map, pull-request plan, acceptance criteria per milestone |
| `REGISTERS.md` | One consolidated decision request, then the decision, defect and risk registers, missing inputs and the authorization register |

Evidence classes are kept apart throughout: local test, CI, hosted verification, production certification. This delivery has only **review** evidence; the code facts come from reading `main` at `cc03c66f`, the deployed Cloudflare Worker bundle and D1 schema and aggregate counts as of 2026-12-29 (UTC).
