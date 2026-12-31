# Outstanding Decisions and Authorization Register

| ID | Decision | Date | Result |
|---|---|---|---|
| A-01 | Rotate and revoke exposed credentials | 2026-12-29 | Recorded as declined by the session that wrote this register; **not restated by the owner in the session that reviewed this PR.** No rotation done. Owner should confirm or re-request. |
| A-02 | Restore exercises into scratch databases | 2026-12-29 | Recorded as declined (same provenance as A-01). |
| A-03 | Create a backup job for the survey database | 2026-12-29 | Recorded as declined (same provenance as A-01). |
| A-04 | Commit these registers on `docs/wfc-cons-003` and open a draft PR | 2026-12-29 | Approved. |
| O-01 | Which commit is the candidate (D-01)? | resolved | `e8fe6ce`; #185 covered by inclusion (see 10) |
| O-02 | Disconnect the retired Vercel Git integration | open | owner |
| O-03 | Who owns `feat/cai-001b-survey-recovery` and the survey Worker (both changed today)? | open | owner |
| O-04 | Purpose and owner of an extra R2 test bucket | open | owner |
| O-05 | Live cutover, DNS change, live data migration, real customer messages, payments | not requested | each needs its own approval |
| A-05 | Merge #185 and #187 under the standing merge policy | 2026-12-29 | Done (`fa03a7d`, `3c261fe`). Merging authorizes no deployment, migration, DNS change, message or payment. |
| O-06 | Create protection for `main` (pull request, one approval, `conformance`, no force push) | open | The session's GitHub proxy refuses ruleset and branch-protection writes; owner applies it in repository settings |
| O-07 | Set the trigger branch or disable auto-deploy on the two Live backup services | open | owner, in Railway settings |
| O-08 | Review and merge #189 (replaces #163); then close #163 | open | independent reviewer, then merge under the standing policy |
| O-09 | Ratify the item-credit balance rule, overpayment rule and the credit and payroll freezes | open | owner; blocks the deferred part of #163 |
| O-10 | Disconnect the Vercel GitHub App; retire the Vercel workflows after #186 merges | open | owner (app); engineering (workflows) |
| O-11 | Independent re-review of #186 at `19e0f4d` | requested | second reviewer |

## Owner-directed enterprise recovery decisions — 2026-12-30

| Decision | Status / effect |
|---|---|
| Recover the mature enterprise experience, integrate useful Cloudflare additions around canonical Railway application and certify before live domain cutover | Owner directed; source/test and documentation work, not release or live migration approval |
| WFC-BPC-001 business-plan conformity for every PR alongside engineering | Owner directed; technical gate/ruleset activation and independent qualified review still pending |
| One canonical enterprise data authority and separate employee scope; preserve valid legacy compatibility | Target integration direction; actual verified mapping, data writer reconciliation and parity pending; no new policy or identity merge |
| Combined frozen candidate, hosted synthetic execution, restore and rollback | Pending candidate/independent review and separately authorized hosted/recovery scope |
| Production deployment, data migration, DNS cutover, live payments/credit, sends, reward payouts, service deletion, credential/permission changes | Not granted by enterprise mandate. Separate explicit authorization required. |

See [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md); keep earlier decisions and historical provenance, do not infer revocation or activation. The live domain remains untouched.

## Legacy financial branch reconciliation (2026-12-30)

#189 migration 041 remains a separate policy-neutral candidate; exact-head conformance succeeded, no independent approving review. #194 migration 042 remains draft; its proposed balance/state and overpayment rule, compensating reversal/refund authority, unapplied receipt treatment, acceleration, provider/deposit evidence lineage, and claimed CAGD/credit-deposit/receivable freezes are **not ratified**. Closure or supersession of historical #163 does not close these obligations. They are tracked in [master register 01](01-MASTER-EXECUTION-REGISTER.md) and M05 I/#209 with #189/#194. No live provider, migration or credit/payroll activation. Do not treat technical approval as policy approval.
