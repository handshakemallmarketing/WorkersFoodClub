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

At the B01 checkpoint, the checker counted **778 tracked paths**: 77 registered,
0 excluded, and 701 without entries or exclusions. The register includes 11
non-file capabilities; all 11 have unresolved owner evidence, and 10 have
unresolved requirement status. The conservative API scan reports 40 candidates,
all 40 still unresolved. These counts do not establish completeness of external
or non-file discovery and are not comparable to the earlier 506-path scan.

The exact register/checker result is recorded below. The strict gate remains
failing: independent capability and integration inventories are absent,
ownership and requirement decisions remain unresolved, and most tracked files
lack review. Completeness requires independent evidence, not a self-declared
status. No gate has been added to conformance while the register remains
incomplete.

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

The original 19-path list below is a historical direct-public-reference scan,
not B01's current route manifest. B01 uses the exact filename-dispatch inventory
and labels source clients, tests, configured job callers, and unknown consumers
separately in `feature-disposition-register.json`. Neither a literal UI
reference nor filename dispatch proves a deployed or operational caller.

### WFC-CONS-005A B01 — shallow Node API inventory

**Checkpoint:** refreshed main `21c081f9b1cdb31cd7add57001259f44207e74c9`
(tree `a55c80da0ffb4d8b6c8052b582df8dd0b4e46d85`); B01 working tree is based
on #214 HEAD `7959516eb4a6d95ad17976b70fa6621beb2f6c62` (commit tree
`d74dbc131174e4c6575578a71652c95d58067cf1`). The B01 results below were
measured before commit on the tree based on that head. Related open PR heads
were refreshed as listed above and in the related-plan table. This batch
modifies only the existing register JSON and this reconciliation document; it
adds no tracked path. The current branch has three paths absent from the pinned main
tree—`docs/wfc-cons-003/feature-disposition-register.json`,
`scripts/check-feature-dispositions.mjs`, and
`tests/node/feature-dispositions.test.mjs`—and no paths removed. Those are
prior #214 branch additions, not B01 additions.

The target was **67/67** tracked shallow Node handlers; **67 distinct handler
entries** were added/retained in the register, with **0 omitted handler IDs**.
The router's direct route for each is `/api/<filename-without-.js>`. Four
configured non-file aliases were separately registered as route capabilities;
**4/4 processed, 0 omitted**. Before B01 the register had 13 entries and 7
non-file capability records. After B01 it has 77 distinct file entries and 11
non-file capabilities. From the 778-path denominator, registered paths rose
by 64 (13→77), exclusions remained 0, and unmapped paths fell by 64
(765→701). Requirement references are not accepted requirements: of the 67
handlers, 58 name an exact UC identifier found in the matrix (1 has the
recognized UC-04 working-baseline status, explicitly not launch authorization;
57 remain unresolved), while 9 are explicitly `Unmapped`. All 67 handler
system-owner and data-owner fields remain `Unresolved`.

The checker reports 74 unresolved file-entry requirement statuses and 154
unresolved file-entry owner fields overall; for B01 specifically, nine
requirements are unmapped and the other 57 exact-identifier links are
unresolved, with 134 owner fields unresolved. Across all non-file capabilities,
10 requirements and 22 owner fields remain unresolved. No requirement was
marked ratified or proposed by B01. Existing mapped UC identifiers document
candidate traceability only.

#### B01 handler and direct-route manifest

The 67 `/api/` paths below are derived from tracked `api/*.js` names; the
server's dispatch code resolves each filename to its default handler only
after rewrites and extension handling. The register has the per-handler
accepted methods, endpoint-specific authentication/policy, source-derived
effects, evidence, and consumer classification. Shared `siteGate` is a test
site/password gate, not endpoint authentication. It does not substitute for
the handler's own auth helper, token check, method check, or environment
condition.

```text
/api/accept-fulfillment             /api/admin-broadcast
/api/authority-directory            /api/authority-invite-cancel
/api/authority-invite-redeem        /api/authority-invite
/api/authority-revoke               /api/authorize-refund
/api/backoffice                     /api/cagd-enrollment
/api/catalog-admin                 /api/catalog-offers
/api/commit-sandbox                 /api/complete-refund
/api/db-health                      /api/employee-membership-end
/api/employee-membership-sync       /api/employee-session-lock
/api/employee-session               /api/enrollment-verify-complete
/api/enrollment-verify-start        /api/fulfillment-plan-schedule
/api/fulfillment-ready              /api/fulfillment-release-code
/api/fulfillment-release-redeem     /api/household-activate
/api/household-invite               /api/item-credit-eligibility
/api/item-credit-receivables        /api/item-credit-repayment
/api/member-auth-challenge          /api/member-auth-verify
/api/member-notifications           /api/member-number-recovery-start
/api/member-number-recovery-verify  /api/member-offers
/api/member-orders                  /api/member-session-end
/api/membership-application-decide  /api/membership-apply
/api/membership-fee-settings        /api/membership-renewal-cron
/api/membership-renewal-invoice     /api/membership-status
/api/membership-subscription-pay-sandbox
/api/membership-subscription-settle /api/offer-intent-purge
/api/offer-intent-summary           /api/offer-intent-verify
/api/offer-intent                   /api/offer-view
/api/operator-orders                /api/owner-bootstrap
/api/pay-sandbox                    /api/paystack-rehearsal
/api/preview-session                /api/process-payment-deadlines
/api/product-request-survey         /api/promotion-compliance
/api/promotions                     /api/qualified-demand
/api/support-case-transition        /api/support-case
/api/system-service-settings        /api/workforce-domains
/api/workforce-tasks                /api/workforce-teams
```

#### Rewrite aliases and effective route resolution

`server/app.mjs` applies an exact configured rewrite before testing
`extension.matches(pathname)`, then filename-dispatches any remaining `/api/`
path. The four non-file alias records each resolve to the shared GET-only
`api/db-health.js` handler with a specific `probe` query:

| Alias | Effective handler URL | Source-backed effect / boundary |
|---|---|---|
| `/api/build-info` | `/api/db-health?probe=build-info` | Rewrite preserves the method; target accepts GET and returns environment and available Railway build/deployment metadata. |
| `/api/auth-readiness` | `/api/db-health?probe=identity-readiness` | Rewrite preserves the method; target accepts GET and returns auth/runtime readiness flags; `liveFundsAuthorized` is false. |
| `/api/auth-client-config` | `/api/db-health?probe=auth-client-config` | Rewrite preserves the method; target accepts GET and returns auth-client configuration/readiness flags; `liveFundsAuthorized` is false. |
| `/api/identity-subject` | `/api/db-health?probe=identity-subject` | Rewrite preserves the method; GET returns `410 LEGACY_OIDC_IDENTITY_PROBE_RETIRED`; other methods fail the target GET guard. |

These are configured aliases, not evidence that any caller uses them. The
optional club extension is initialized only when `CLUB_SITE_ENABLED=true`.
Independent set comparison found **zero exact-path overlaps** between the
current 67 shallow `/api/<handler>` paths and `worker-app/mount.mjs`'s `EXACT`
set. Extension precedence still matters generally because it claims listed
paths before filename dispatch; do not describe the current shallow API set as
colliding with that set. Alias rewrites run first. Actual runtime flag values,
deployment, external callers, endpoint traffic, and operational activation are
unknown.

#### B01 consumer, policy, requirement, and ownership outcomes

Each handler record distinguishes a static public client reference from a test
reference and from configured runner references. The only job-caller
observations are source-defined runner calls for renewal and offer-intent
purge; their scheduler activation remains unverified. Paystack rehearsal has a
test-runner caller definition, not proof of execution. A test reference is not
an operational consumer. No route is declared operationally reachable solely
from filename dispatch, UI code, or a job configuration.

Methods and authorization are per-handler rather than inferred from the
shared router: method allow-lists, application scopes/operator tiers,
production-access checks, member-session tokens, preview-only behavior,
cron secrets, challenge/rate-limit flows, and explicit unauthenticated
read/telemetry handlers are recorded separately. In particular,
`api/db-health.js` has public-style GET probes without an endpoint-auth helper;
the shared site gate must not be counted as endpoint authentication. The
optional extension is not an API-handler collision, and no separate route
alias is treated as an API file.

The 58 exact UC identifiers are source-row references only. The handler
records with `requirement_status: Unresolved` are not accepted requirements;
the nine `Unmapped` handlers remain in the decision queue. All 67 handlers
have unresolved system/data ownership. The four aliases are separately
unmapped with unresolved ownership. The 40 conservative orphan candidates
remain unresolved; B01 does not turn a missing direct public reference into a
retirement or “unused” determination.

The 40 exact unresolved checker candidates (all dispositioned as unresolved,
not retirement candidates) are:

```text
api/admin-broadcast.js                 api/backoffice.js
api/cagd-enrollment.js                 api/employee-membership-end.js
api/employee-membership-sync.js         api/employee-session-lock.js
api/fulfillment-plan-schedule.js        api/household-activate.js
api/household-invite.js                 api/item-credit-eligibility.js
api/item-credit-receivables.js          api/item-credit-repayment.js
api/member-auth-challenge.js            api/member-auth-verify.js
api/member-number-recovery-start.js     api/member-number-recovery-verify.js
api/member-session-end.js               api/membership-apply.js
api/membership-renewal-cron.js          api/membership-renewal-invoice.js
api/membership-status.js                api/membership-subscription-pay-sandbox.js
api/membership-subscription-settle.js    api/offer-intent-purge.js
api/offer-intent-summary.js              api/offer-intent-verify.js
api/offer-intent.js                      api/offer-view.js
api/paystack-rehearsal.js                api/preview-session.js
api/process-payment-deadlines.js         api/product-request-survey.js
api/promotion-compliance.js              api/qualified-demand.js
api/support-case-transition.js           api/support-case.js
api/system-service-settings.js           api/workforce-domains.js
api/workforce-tasks.js                   api/workforce-teams.js
```

An orphan candidate means the checker's conservative direct-public-source
matcher did not find a qualifying literal call; it does not prove a lack of
other callers. Test-only references and the two configured cron-runner source
calls are captured separately in the corresponding handler entries, but do
not clear the matcher's independent-review requirement. Requirement conflicts
and decisions still queued include the unratified item-credit rule in #194,
the distinction between the UC-14 member product-request survey and the
separate acquisition Worker survey, and the absence of an exact UC for guest
offer-intent retention/summary surfaces. No accountable system or data owner
was established for any B01 handler or alias; no assignee is inferred.

The checker flags `api/household-activate.js`,
`api/household-invite.js`, and `api/system-service-settings.js` despite
route references in `public/activate.html`, `public/household.html`, and
`public/service-settings.js`; those call forms are not recognized by its
conservative matcher. This is a known scan mismatch, not evidence that these
pages or endpoints are active. Their per-handler consumer and ownership status
remains unresolved.

#### Exact B01 checker results

On the pre-commit B01 working tree based on HEAD
`7959516eb4a6d95ad17976b70fa6621beb2f6c62`, Node `v22.23.5`, the report found
baseline availability `true`, 778 surfaces,
77 mapped entries, 0 exclusions, 701 unmapped paths, 11 non-file capabilities,
40 orphan candidates and 40 unresolved orphan reviews, and **0 structural
errors**. Strict completeness remains false in all six categories
(inventory, orphan reviews, requirements, owners, capabilities, integrations);
the checker `--check` therefore remains failing as intended. No failure was
cleared by marking a route complete. The 3 new-path deltas listed above and
0 removals are from the complete branch-vs-main tree comparison, not paths
created by B01.

Targeted command: `PATH=/opt/hostedtoolcache/node/22.23.5/x64/bin:$PATH node
--test tests/node/feature-dispositions.test.mjs` — **21 passed, 0 failed,
0 skipped**, Node `v22.23.5`. Direct
`node scripts/check-feature-dispositions.mjs --check` returns **1** because
strict completeness remains false; its structural `errors` array is empty.
These are pre-commit B01 tree test/check results, not hosted-CI evidence.
PostgreSQL, CodeQL, hosted Actions approval, and live runtime checks were not
run for this documentation/register batch. No deployment, transaction,
credential inspection, external campaign, or infrastructure mutation was
performed.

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
