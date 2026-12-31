# Customer acquisition intelligence (WFC-CAI)

Track B of the WorkersFoodClub programme. Track A (WFC-M4: engineering integrity and operational readiness) runs in parallel in PRs #185 and #186; nothing here depends on or changes them.

Status: **WFC-CAI-001A audit delivered for owner review; WFC-CAI-001B in progress. Nothing is deployed or certified.** In 001B the live exposure was assessed and the survey Worker source was recovered; the recovered source, its 17 local tests and the two repository-only defect fixes are in a separate code pull request (`workers/survey`), not in the documents merged here. No live message, airtime, payment, supplier contact or change to the live Worker, its database, its settings or DNS was made.

| Document | Content |
|---|---|
| `CAI-001A-AUDIT.md` | Current-state architecture, repository inventory, live-survey findings, existing question mapping, workflow diagram |
| `TRACEABILITY.md` | 48 requirements classified and traced to the mandate and WFC-BP-002 |
| `DESIGN.md` | Proposed database and API changes, M4 dependency map, pull-request plan, acceptance criteria per milestone |
| `CAI-001B-EXPOSURE.md` | Source recovery result, change attribution, live settings, data reconciliation, exposure assessment and a prepared containment procedure |
| `REGISTERS.md` | One consolidated decision request, then the decision, defect and risk registers, missing inputs and the authorization register |

## How to read the status words

| Word | Meaning | Where it comes from |
|---|---|---|
| Observed | Read directly from a source (repository, Cloudflare API, a live GET request). The source is named. | Audit and exposure documents |
| Inferred | A conclusion drawn from observations. Marked as inference where it appears. | Audit and exposure documents |
| Proposed | A design or option put forward for decision. Not a decision. | `DESIGN.md`, decision register |
| Directed | The owner's recorded direction (the WFC-CAI-001A review and the WFC-CAI-001B mandate). Binding on scope, not proof that the work exists. | `REGISTERS.md` section 0 |
| Implemented | Merged code with tests. Nothing in this document set is implemented. | Code pull requests |
| Certified | Independent review plus exact-head CI plus hosted evidence where the claim needs it. Nothing here is certified. | Certification register |

Nothing in these documents authorizes a live change, a deployment, a message, a payment or a launch.

Evidence classes are kept apart throughout: local test, CI, hosted verification, production certification. This delivery has only **review** evidence; the code facts come from reading `main` at `cc03c66f`, the deployed Cloudflare Worker bundle and D1 schema and aggregate counts as of 2026-12-29 (UTC).

## Current M05 integration (2026-12-30)

Acquisition is an integrated capability, not a separate storefront. [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) is the current standing work-package/acceptance baseline; D/E/F/G/H/K cover survey provenance, prospect/consent, demand, procurement/stock, canonical simulated purchasing and first fulfilled/repeat measurement. Keep the survey/intake and consent useful Cloudflare additions, but retain one canonical member relationship; do not duplicate accounts or infer ordering/consent from responses. Historical PR/branch statuses above are not current; refresh actual evidence. No live campaign, migration, payouts or cutover authorized.
