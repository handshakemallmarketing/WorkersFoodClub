# Source and Feature Reconciliation Matrix

## WFC-CONS-005A snapshot (2026-12-30)

Main at inspection: `21c081f9b1cdb31cd7add57001259f44207e74c9`. The
following open heads are candidates, not part of this main baseline:

| PR | Head | Reconciliation boundary |
|---|---|---|
| #189 | `017d170c097a974732b1b1495568b85833f3dac1` | Payment evidence remediation replaces part of #163; not merged. |
| #194 | `ec9c51e25a6e30b7b75bc98c9aecc51f614377bb` | Draft stacked on #189; credit rule requires owner ratification. |
| #191 | `c04a955fe3638d1390d2771b6b54d58a55f9ed94` | Draft ownership and disaster-recovery observations, not an ownership assignment here. |
| #199 | `f412642372402aa3db5071888d0addc302e96a02` | Draft master-register and certification reconciliation; avoid duplicating its edits. |
| #163 | `d0cf4754491886f8aa8c14900f043eb481717789` | Superseded draft; residual obligations still require explicit disposition. |

### Related Stage 1 plans, refreshed 2026-12-30

| Draft | Reviewed head | Source-backed observation; not an authority decision |
|---|---|---|
| #215 | `54f6a2f3ec22644aa191f590314b27d223765dfe` | `workers/survey/PROVENANCE.json` and `workers/survey/wrangler.jsonc` record recovered source and intentionally incomplete deployment configuration; the plan's prior deployment comparison is historical, not current equivalence. |
| #216 | `75e3f2ddd3f7e31663ee978f45b4984ac9144c51` | `server/app.mjs` discovers handler filenames; `config/routes.json` defines rewrites. The proposed capability manifest is not an implemented authorization registry. |
| #217 | `483fe7c5d9416af440ec0bce572a03754355d191` | `scripts/railway-release-control.mjs` and `scripts/verify-railway-release.mjs` are tracked release-control surfaces. Provider retirement and equivalent controls are not certified by the plan. |

These are separate draft plans. Source presence and historic reports do not
establish deployment, operational ownership or authorization. All three remain
gated on independent acceptance of #201; none authorizes a live operation.

### Whole-tree working inventory, 2026-12-30

At the current working tree, `features:report` counted **778 tracked paths**:
13 registered, 0 excluded, and 765 without entries or exclusions. Nine of the
13 entries have an explicitly unmapped requirement; a further entry has
unresolved requirement authority. All 13 have unresolved system and data
owners. The register also records seven non-file capabilities,
all unresolved; six have unmapped requirements. The scanner reports 40
unresolved API review candidates. Its conservative call detection differs from
the earlier literal-reference scan, so neither that count nor this whole-tree
denominator is comparable to the prior 506-path figure. These seven capabilities
are the recorded set, not proof that the non-file universe is complete.

The strict gate remains failing: independent capability and integration
inventories are absent, ownership and requirement decisions remain unresolved,
and most tracked files lack review. Completeness requires independent evidence,
not a self-declared status. No gate has been added to conformance while the
register remains incomplete.

The working file-level register is `feature-disposition-register.json`. It is
**incomplete**, not an operational-readiness or retirement decision. Run
`npm run features:report` for the whole tracked-file universe, changes from the
pinned commit/tree, unmapped files, explicit exclusions and an API review
queue. Fetch the pinned commit if a shallow checkout does not contain it.
Tracked files include documents and tests; they are not all executable. The API
queue is a heuristic, not evidence that an operational consumer exists or does
not exist. No candidate is a deletion decision.

`npm run features:check` fails while completeness and independent evidence
requirements are not met. It is not yet part of conformance. The inventory,
documents, external integrations,
policies, environment ownership and runtime activity still need individual
review. `Unresolved` denotes unknown ownership, not an assignment.
Requirement status, code presence, local tests and historical observations
must not be confused with ratification or exact-head hosted proof. No live
operation is authorized.

The checker supports independently approved evidence records through an
injected trusted verifier, exercised only by synthetic test fixtures. The CLI
has no configured verifier or trust root; a prior commit or a named reviewer is
not proof of independence. Thus a real complete register still cannot pass
until an authorized verification mechanism is integrated and independently
reviewed. Do not treat the synthetic positive fixture as acceptance evidence.

### Direct-reference candidates reviewed against the repository

The following are the original 19 filename-derived API paths without a literal
public HTML/JavaScript reference. Tests show an exercised or declared path,
not an operational consumer. Unless noted otherwise, actual callers and
system/data ownership remain unresolved. The server's filename-based dispatch
(`server/app.mjs`) is not evidence that a caller exists or that the path is
enabled in any environment.

| Handler | Repository evidence other than the handler | Consumer / decision |
|---|---|---|
| `cagd-enrollment` | `tests/node/j26-j30-policy-contracts.test.mjs` | Test reference only; unresolved. |
| `employee-membership-end` | `tests/node/employee-sponsored-membership-contract.test.mjs` | Test reference only; unresolved. |
| `employee-membership-sync` | `tests/node/employee-sponsored-membership-contract.test.mjs` | Test reference only; unresolved. |
| `employee-session-lock` | `tests/node/sw1-employee-session-routes.test.mjs` | Test reference only; unresolved. |
| `item-credit-eligibility` | `tests/node/j26-j30-policy-contracts.test.mjs` | Test reference only; unresolved. |
| `item-credit-receivables` | `tests/node/j26-j30-policy-contracts.test.mjs` | Test reference only; unresolved. |
| `item-credit-repayment` | `tests/node/credit-repayment-allocation.test.mjs` | Test reference only; unresolved; #194 is an unratified draft. |
| `membership-apply` | `tests/node/club-mount.test.mjs` | Test checks mount boundary, not a caller; unresolved. |
| `membership-renewal-cron` | `config/jobs.json`, `scripts/run-renewal-cron.mjs` | Intended job caller; scheduling requires separate approval. |
| `membership-renewal-invoice` | `tests/node/membership-annual-invoice.test.mjs` | Test reference only; unresolved. |
| `membership-subscription-settle` | `tests/node/membership-subscription-settle.test.mjs` | Test reference only; unresolved. |
| `offer-intent-purge` | `config/jobs.json`, `scripts/run-offer-intent-purge.mjs` | Intended job caller; scheduling requires separate approval. |
| `offer-intent-summary` | `tests/node/offer-intent-summary.test.mjs` | Test reference only; unresolved. |
| `paystack-rehearsal` | `scripts/test-paystack-provider-rehearsal.mjs` | Hosted Preview rehearsal caller is defined; execution and other consumers unresolved. |
| `process-payment-deadlines` | `tests/node/j22-j24-qualified-demand-policy.test.mjs` | Test reference only; unresolved. |
| `product-request-survey` | `tests/node/business-logic-v2-a8-survey-noncommitment.test.mjs` | Test reference only; unresolved. |
| `qualified-demand` | `tests/node/j22-j24-qualified-demand-policy.test.mjs` | Test reference only; unresolved. |
| `support-case-transition` | `tests/node/business-logic-v2-a10-support-transition.test.mjs` | Test reference only; unresolved. |
| `support-case` | `tests/node/business-logic-v2-a10-support-case.test.mjs` | Test reference only; unresolved. |

These are investigation notes, not retirement dispositions or evidence of
live use. A job definition and rehearsal do not establish deployment, schedule
activation, authority, or successful operation.

The conservative reference scanner also reports `household-activate`,
`household-invite`, and `system-service-settings`. Direct calls are present
in `public/activate.html`, `public/household.html`, and
`public/service-settings.js` respectively; these are scanner false positives,
not proof that any page is enabled or operational. Review their policy,
effects and owners separately.

### Non-file entry points and integrations: initial review

| Surface | Tracked evidence | Boundary and remaining decision |
|---|---|---|
| Main HTTP API dispatch and route aliases | `server/app.mjs`, `config/routes.json` | File-derived dispatch and configured rewrites; actual callers, environment and ownership are unresolved. |
| Optional club mount and its path sets | `server/index.mjs`, `worker-app/mount.mjs` | Conditional mount; configuration alone does not establish activation. Individual paths, effects and ownership need review. |
| Renewal and purge cron triggers | `config/jobs.json`, `ops/jobs/renewal.railway.json`, `ops/jobs/purge.railway.json` | Defined job commands; scheduling requires separate approval. Owner and current scheduler state remain unresolved. |
| Survey Worker and database binding | `workers/survey/wrangler.jsonc`, `workers/survey/README.md` | Recovered, deliberately incomplete deployment configuration; source does not establish current deployment parity or data ownership. |
| Database access | `packages/db/index.mjs`, `server/index.mjs` | Application database integration; environments, operating owner and recovery evidence require review. |
| Payment-provider rehearsal | `scripts/test-paystack-provider-rehearsal.mjs`, `api/paystack-rehearsal.js` | Rehearsal caller exists; no live payment or hosted test is authorized by this record. |
| Release control | `config/release-targets.json`, `scripts/railway-release-control.mjs` | Configuration and guard evidence only; current infrastructure state and retired-provider replacement are outside this review and remain open in #202. |

This list is deliberately incomplete and cannot clear the strict gate. Each
trigger, alias, external consumer and effect still needs a structured
disposition, policy authority, independent evidence and owner or explicit
unresolved status.

Method: file-level and patch comparison against `main`; refreshed after #185 and #187 merged (`main` `3c261fe`). Evidence level DO unless noted.

| Activity | Purpose | Owner | Unique vs `main` | Overlap | Review / cert | Integration order |
|---|---|---|---|---|---|---|
| `railway-move` (`b2dd995`) | Original Railway move, backup jobs, WIP Worker port | prior Claude session | **None.** `backup/*`, runbook, spec and plan are byte-identical on `main`; `worker-app/` superseded by #184 | #181, #183, #184 | n/a | Retire; keep branch as historical evidence (do not delete) |
| #183 / #184 (merged) | Railway reconciliation; Worker v42 consolidated | merged | n/a | n/a | merged | done |
| #185 `feat/backoffice-foundation` `6dbaa5d` | Read-only people, things, relationships, audit, search | owner repository | Backoffice | Base of #186 | **Merged** `fa03a7d`. CI green; independent exact-head approval; hosted evidence by inclusion in `e8fe6ce` (D-01) | done |
| #186 `feat/integrated-public-experience` `19e0f4d` | Single homepage, sign-in chooser, shared nav, safe redirects | UV | Public experience | Based on #185; overlaps member session client | CI green; review UV | 2nd, retarget to `main` after #185 |
| #187 `docs/cai-001a-audit` | Acquisition requirements, capability audit, exposure assessment | owner repository | Docs only | Overlaps workstream C | **Merged** `3c261fe`; CI green | done |
| `feat/cai-001b-survey-recovery` | Recover survey source into GitHub | owner repository | Worker source, tests, schema baseline | Overlaps deployed survey Worker v5 | CI green; independent review pending | code PR next |
| `fix/survey-preference-bounds` | Survey fix | UV | UV | UV | UV | Inspect |
| 230+ other branches (`business-logic-v2/*`, `sw1-*`, `a0/*`, `backup/*`, `claude/*`) | Historical | various | Not yet classified | | | Classify in a later pass |

Open items: classify the remaining branches by merged/unmerged and last activity; confirm owners.
