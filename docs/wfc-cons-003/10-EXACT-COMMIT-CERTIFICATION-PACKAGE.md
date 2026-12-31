# Exact-Commit Certification Package

A candidate is one 40-character SHA with CI, hosted run and independent review evidence for that exact SHA. Evidence for a different SHA is carried forward only with a written justification that the code is materially the same.

**Candidate: `e8fe6ce3237a1444e250e88d4c534a5576d468ed`** (hosted request 10, hosted verified).

| Evidence | #185 `6dbaa5d` (merged as `fa03a7d`) | #186 `19e0f4d` |
|---|---|---|
| CI | conformance and enrollment-contract success; the retired `Vercel` status failed and is not a required check | success |
| Hosted run on this exact SHA | none standalone; covered by inclusion in `e8fe6ce` (code byte-identical, no migration difference, see 01 D-01) | none on this SHA; differs from `e8fe6ce` in `docs/consolidation/*.md` only |
| Independent review of this head | approved at this head by a second reviewer | changes requested earlier; re-review in progress |

Conditions that would require another hosted run: a change to code, migrations or runtime configuration relative to `e8fe6ce`, or a change in the certification conditions.

## Current enterprise candidate status — 2026-12-30

No combined exact candidate is frozen. Current main `bfe8a032e366fd3fef645fc5fddce7d45aab8f8d`, #220 draft head `0be642b8b5fa83853a686fe00a7f62ffd648ceef`. Direct GitHub results at that head: [conformance PASS](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52878365444); [Production Access v2 PASS](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52878365440); PR186 browser SKIPPED; [fixture Chromium FAIL 0/4](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52878365566), common setup wait for visible CTA before substantive journeys. 29 focused tests reported locally; no independent approval or hosted run. #219 previous head had engineering success but business check failure; enforcement not activated. All material candidate changes require rerun.

Required future package (E1–E9, [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md)): exact 40-char SHA and diff vs historical runtime, PR/head/body-bound business evidence and documented independent business review (human approval not required) and actual ruleset state, full CI run IDs and skips, runtime/deployment/env/config/schema/migration identity, isolated synthetic real-browser and PostgreSQL journey steps/results & negative/concurrency tests, evidence of old-view parity and one authority, privacy, one scheduler per job, measured backup/restore, containment/rollback including reverse-write reconciliation, sanitized evidence and independent separate engineering/operational/commercial verdict. Owner live release decision separately recorded. Earlier `e8fe6ce` Request 10 is historical and cannot certify this combined candidate. NOT CERTIFIED.
