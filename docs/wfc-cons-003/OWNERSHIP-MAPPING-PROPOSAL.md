# WFC-CONS-006 — System/data stewardship routing proposal

**Status: proposed, not ratified; no change to approved ownership.** Source snapshot: `f499ed1a95d554934bf37c7ecbba47ba8b9e377c` (tree `bd327444905039d75575486ada4112f26605e471`). Companion to the [canonical ownership register](05-CANONICAL-IDENTITY-AND-DATA-OWNERSHIP-REGISTER.md) and [path disposition register](feature-disposition-register.json).

## Scope and evidence

- All 805 original file paths and six additional tracked paths are included (811 unique paths).
- 252 paths were fetched at the pinned revision and matched to their exact Git blob; remaining original paths rely on the prior path-specific register and exact tree; remaining new paths use the exact tree. Pinned reads establish source retrieval, not verified semantics, deployment, or production access.
- All 805 original system-owner and data-owner fields remain unresolved (**1,610** fields). The 232 separate capability records are outside this path proposal and remain subject to their own traceability and ownership review.
- The [authority matrix](../business-logic-v2/authority-matrix.yaml) defines engineering roles, not real-world accountable people or runtime permissions. Candidate system stewardship, proposed data review lead and co-review domains are explicitly separate; the primary lead is not a data controller.
- The mapping is rule-assisted and source-referenced, not 811 independent human reviews. File-name/relationship signals must be checked against concrete semantics, particularly shared paths and cross-domain APIs. A0 triages documentation/control/no-domain cases without claiming customer-data ownership.

| Matrix role | Mandate | Proposed system review lead paths | Business domain co-review paths |
|---|---|---:|---:|
| A0 | Integration, dependencies and registers | 354 | 0 |
| A1 | Independent conformance review | 52 | 0 |
| A2 | Membership, household, beneficiary and membership billing | 45 | 162 |
| A3 | Product, SKU, offer, basket, commitment and commercial limits | 12 | 57 |
| A4 | Economic obligation, payment, settlement evidence, receivables, credit, payroll and refund | 19 | 146 |
| A5 | Demand signals, pools, product requests and forecast | 12 | 45 |
| A6 | Supplier, RFQ, procurement and receipt | 0 | 1 |
| A7 | Inventory, reservation, allocation, fulfillment and release | 12 | 63 |
| A8 | Communications, surveys, referrals, rewards and promotions | 19 | 63 |
| A9 | Operator, permissions, authority, approvals and feature controls | 50 | 224 |
| A10 | Support, savings, employer administration and exceptions | 9 | 49 |
| A11 | Independent adversarial testing and falsification | 212 | 0 |
| A12 | Canonical vocabulary and shared contracts | 15 | 22 |

These are counts of routing recommendations, not people, approvals, ownership transfers, or coverage certification. Domain columns overlap. Rows without a business data domain go to A0 for triage.

## Non-negotiable boundaries

- Railway PostgreSQL is the canonical target, not proof that any particular live service uses it. Confirm service, environment, table, writers, readers, retention and restoration separately.
- Club Worker D1 sources and PostgreSQL compatibility replicas are preserved, not declared new identity, catalog or money authority. Survey D1 is intake/provenance only; it cannot create canonical members, obligations, payments or qualified demand merely through a response. R2 is media, and backups are replicas.
- Financial, identity, employee/role, fulfillment, and privacy authorities remain separate: no live Paystack, payment mutation, fulfillment release, credential installation, destructive operation, import, email or production deployment is authorized.
- A1 independent conformance and A11 adversarial test roles do not approve their own feature work. Shared contracts require A1 review and A0 integration. This proposal does not bypass the authority-evidence verifier in `scripts/check-feature-dispositions.mjs`.

## Decision workflow

1. Review candidate paths by the queue in each row (parent #200); prioritize capability/activation policy (#203), survey source and campaign (#204), prospect lifecycle and consent (#205), demand intelligence (#206), supplier/RFQ/procurement (#207), authenticated multi-member purchasing and settlement (#208), deferred financial boundaries (#209), and scheduler/recovery/certification (#212). These are related work queues, not evidence that each issue owns every associated domain; parent #200 retains the outstanding ownership decision.
2. Ratify or correct routing by domain; nominate a named accountable system owner and data owner, define the scope of that person's authority, and record disagreements and cross-domain handoffs. The System Owner's ratification and independent evidence requirements remain in force.
3. For operational rows confirm canonical store, read/write interfaces, actual environment/binding, authorized actor, retention, and data lifecycle; for source-only evidence/test rows identify evidence-maintenance accountability rather than inventing a live data owner.
4. Produce immutable, independently authenticated approval evidence with separately verified authority under the existing disposition checker. Only then may the original `system_owner`/`data_owner` fields be changed. Do not close parent issues or assert certification from this work.
5. Reconcile 232 capability obligations and any newly added files (including the four files in this PR) in a subsequent snapshot. The proposal itself deliberately excludes its own future blob from a pre-change baseline.

## Validation

`node --test tests/node/ownership-mapping.test.mjs` tests the completeness and integrity validator with rejection cases. With the pinned commit in a full checkout, `node scripts/check-ownership-mapping.mjs` independently compares paths and blob IDs to the commit tree; an unavailable commit is an error, not a pass. A separately retrieved exact tree inventory may be passed with `--snapshot-json`. Neither check verifies human identity, source semantics or authority.
