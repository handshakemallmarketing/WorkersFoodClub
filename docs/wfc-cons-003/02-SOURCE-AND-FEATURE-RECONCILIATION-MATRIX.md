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

At the historical parent checkpoint `69ca299652e1a0b6d4fd1acac792390fa223efdf`,
after the second consolidation documentation sub-batch, the checker counted
**778 tracked paths**:
778 registered, 0 excluded, and 0 without entries or
exclusions. The register includes 232 non-file capabilities; all 232 have
unresolved owner evidence, and 231 have unresolved requirement status. The
conservative API scan still reports 40 candidates, all unresolved. These counts
do not establish completeness of external or non-file
discovery and are not comparable to the earlier 506-path scan.

The subsequent commit `5ec86992ceeb44072909d59848aab1031d858e0e`
(`Add bounded source surface discovery report`) added the discovery script and
test registration, bringing the count from 778 to **780 tracked paths** at
exact head `5ec86992ceeb44072909d59848aab1031d858e0e`. The 778 figures in this
section and the B01/B02 records below remain historical measurements at their
stated heads; they are not denominators at that head.

The exact register/checker result is recorded below. The strict gate remains
failing: independent capability and integration inventories are absent,
ownership and requirement decisions remain unresolved, and most tracked files
lack independent review. Completeness requires independent evidence, not a self-declared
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

### Prioritized decision and ownership queue

The roles below are decision roles, not verified assignees. Until independent
authority and ownership evidence is supplied, all system and data owners
remain unresolved. Choices describe questions, not recommendations to activate.

| Priority / IDs | Decision and choices to resolve | Decision role / evidence |
|---|---|---|
| P0 / CAI-R01, DEC-CAI-01 | Resolve eligibility wording and identify the correct decision reference; do not reuse the architecture decision ID as eligibility authority. | System Owner role identified by `docs/acquisition/TRACEABILITY.md`; accountable person and independent approval unresolved. `docs/acquisition/REGISTERS.md` identifies DEC-CAI-01 as architecture. |
| P0 / UC-01, UC-02, BLV2-DEC-031, AUTH-MEMBERSHIP-001 | Reconcile the older enrollment amendment with the declared verify-before-provision policy, or document an authorized supersession. | Membership policy owner unresolved; `docs/business-logic-v2/decision-register.jsonl`, `docs/policies/AUTH-MEMBERSHIP-001-member-admission.md`, and the amendment identified above. |
| P0 / UC-08, UC-10, PR-15–18 | Confirm authoritative payment qualification and exact-release reversal/recovery evidence before treating demand as qualified. | Commercial/payment policy and system owners unresolved; `docs/business-logic-v2/policy-ratification-truth-matrix-reconciliation-v1.1-2026-09-19.yaml`, `lib/qualified-demand-policy.js`, `api/pay-sandbox.js`. |
| P0 / UC-11, UC-12, PR-19, PR-20, #189, #194 | Keep item-credit origination and live payroll deduction withheld; separately decide credit terms and the unresolved direct-allocation and obligation-match rules. | Financial and legal decision owners unresolved; policy reconciliation and `tests/node/credit-repayment-allocation.test.mjs`. No feature or live-funds authorization follows. |
| P0 / all surfaces and capabilities | Establish accountable system and data owners, and an independently reviewable authority/trust mechanism; a workstream label or self-attestation is insufficient. | Owner/independent reviewer roles; actual assignments and verifier trust root unresolved. `feature-disposition-register.json` and `scripts/check-feature-dispositions.mjs`. |
| P1 / CAI-R35–R38, DEC-CAI-09 | Reconcile the proposed backoffice-only outreach design with the later declared separate-interface decision; preserve disabled sending pending separate authorization. | Decision owner unresolved; `docs/acquisition/DESIGN.md` and `docs/acquisition/REGISTERS.md`. Neither establishes current DNS or deployment. |
| P1 / UC-14, CAI-R04, UC-15, DEC-CAI-03 | Decide member survey versus acquisition survey integration and qualifying reward events/economics; preserve survey non-commitment and separate consent. | Commercial/privacy and reward decision owners unresolved; both traceability matrices and `docs/acquisition/REGISTERS.md`. |
| P1 / renewal and retention schedulers | Decide scheduler ownership and guest-intent retention authority; separately verify intended consumers and recovery without executing jobs. | Operations and data owners unresolved; `config/jobs.json`, `ops/jobs/README.md`, and the two scheduler capabilities in the register. |

**Business consequences and options for the same queue:** CAI-R01 determines
who may be invited; choose an authorized eligibility definition and correct
decision reference. BLV2-DEC-031 / AUTH-MEMBERSHIP-001 affects when an
applicant becomes a member; reconcile the older sequence or explicitly
supersede it. PR-15–18 affects which demand counts toward fulfillment; confirm
payment-qualified treatment and recovery evidence before relying on counts.
PR-19/20 and #189/#194 affect exposure to credit and payroll deductions;
retain the current withholding or obtain separate authorized terms and
implementation review. Missing ownership/trust evidence prevents certification;
designate accountable system/data owners and an independent reviewer or keep
the gate blocked. DEC-CAI-09 affects outreach interface ownership and consent
control; reconcile the two designs without enabling sending. DEC-CAI-03
affects reward liability and the distinction between survey interest and
commitment; decide the qualifying event and permitted economics or retain the
open decision. Scheduler decisions affect invoice timing and deletion of
retained guest data; approve a verified owner and retention rule or leave
activation unapproved. These options do not ratify a requirement.

### Non-file inventory cross-check (partial)

The 232 recorded capabilities comprise 64 `main-`, 49 `standalone-`, 59
`club-`, 42 `survey-`, and 18 other IDs in the register. This is a count by ID
prefix, not independent proof of a complete universe. A separate bounded source
cross-check found the two job declarations in `config/jobs.json`, their runner
calls in `scripts/run-renewal-cron.mjs` and `scripts/run-offer-intent-purge.mjs`,
the optional mount in `server/index.mjs` and `worker-app/mount.mjs`, and the
survey entry point in `workers/survey/src/worker.js`. These correspond to
recorded scheduler, mount and survey capabilities. `lib/member-auth-challenge-delivery.js`,
`lib/external-service-runtime.js`, and `lib/production-oidc-auth.js` also
identify provider-integration code, but this pass does not enumerate every
external integration or establish deployed settings. Source configuration and
historical observations cannot clear the 232 unresolved capabilities, the
independent integration inventory or any operational ownership.

### Reproducible source-discovery increment

Run `node scripts/discover-source-surfaces.mjs` from this checkout for a JSON
report with stable source-derived IDs, candidate capability matches, unmatched
capability IDs, duplicate IDs and repeated table/route names. The extractor reads
tracked files, not a hosted system; fixtures run with
`node --test tests/node/discover-source-surfaces.test.mjs`. It does not modify
the register or affect the strict gate. Matching requires the exact source file
in a capability's evidence plus a lexical mention; it is **not** a semantic
mapping, an independent approval, or a completeness claim.

At the source checkpoint based on `69ca299652e1a0b6d4fd1acac792390fa223efdf`, including the two new registered
discovery/test files: 18 rewrites, 4 redirects, 67 shallow handlers, 2 jobs,
93 literal route comparisons, 21 workflow/event pairs, 46 migration files,
82 SQL table-declaration candidates, 4 SMS adapter declarations and 6
configuration files were found. There are no duplicate discovery IDs, four
repeated table names and three shared route literals. Of 232 registered
capabilities, 67 have no candidate match in this bounded scan. In particular,
21 workflow triggers, 46 migrations, 82 table declarations and 4 adapters
have no lexical capability match; their **file** dispositions are separate.
These are reconciliation gaps to review, not proof that each is a missing
business capability. Dynamic patterns, aliases beyond these sources, other
providers and database declarations remain outside this extractor.

At discovery-fix commit `49f464b`, the same report additionally emits 51
mount EXACT declarations and three mount PATTERNS from `worker-app/mount.mjs`,
with source lines and mounted-only context. Nine EXACT paths also have a
mount comparison; 42 did not. Forty-four also have a Worker comparison.
These are distinct claims: a standalone Worker comparison does not prove a
conditional mount is enabled. `mountRouteComparisons` lists lexical pairs;
all three patterns lack lexical capability matches and remain unresolved.
All 51 exact declarations have lexical matches, but these are not verified
mappings. Four newly matched IDs, `main-route-account-unmounted`,
`main-route-login-unmounted`, `main-route-prices-unmounted`, and
`main-route-privacy-unmounted`, describe fallback behavior and are false
positives for mounted ingress. Accordingly the unmatched-ID count falling
from 67 to 63 does not establish four newly reconciled capabilities.
Manual source reconciliation pairs the event-calendar, image, and member
login-history patterns respectively with existing
`club-route-event-calendar-pattern`, `club-route-image-pattern`, and
`club-route-member-login-history-pattern`. Their corresponding
`standalone-route-event-calendar-pattern`, `standalone-route-image-pattern`,
and `standalone-route-member-login-history-pattern` IDs describe separate
standalone dispatch, not duplicate proof of mounted ingress. These pairs do
not resolve hosted reachability, ownership or authority.

The SQL count rose from 82 to 128 declarations: 82 PostgreSQL migrations,
13 `club` PostgreSQL declarations in `worker-app/schema.sql`, 18 historical
D1 snapshot declarations in two archived files, and 15 recovered survey D1
declarations. The report retains source, dialect, line and namespace context
and lists 13 repeated names, not necessarily duplicate effective tables.
All 128 currently lack lexical capability matches; no capability is minted
from a file declaration. Unquoted SQL identifiers are supported; hosted
schema and ownership remain unknown. The extractor reports unsupported
workflow trigger syntax explicitly; the present tracked scan reports none.
Source presence does not verify deployment, authorization, or effective state.

Examples show why matches require review: `/api/auth-readiness` rewrites to
the health handler while remaining a distinct alias; `/signup` redirects to
`/join`. The `/api/logout` literal occurs in both mounted and standalone
source, not necessarily duplicate behavior; `/` appears in different Workers.
`member_session` appears in more than one migration, not necessarily two
tables. The candidate for `redirect:/app.html` includes `main-route-app` as
well as the redirect: the former is a lexical false positive, not a duplicate.
The SQL and route regular expressions can also match guards or strings rather
than actual reachable surfaces. Owner identities, enabled schedules, hosted
ingress, provider bindings and effective database state remain unknown and
require an authorized independent source; no live inspection is implied.

### Direct-reference candidates reviewed against the repository

The original 19-path list below is a historical direct-public-reference scan,
not B01's current route manifest. B01 uses the exact filename-dispatch inventory
and labels source clients, tests, configured job callers, and unknown consumers
separately in `feature-disposition-register.json`. Neither a literal UI
reference nor filename dispatch proves a deployed or operational caller.

### WFC-CONS-005A B06 — later document sub-batches

These are later B06 sub-batches, continuing the earlier B06 record below, not
precommit B02 measurements. Their commits, in order, are
`4c80a8ebbf5a66f7f6eb89ab107794f58de1d546`,
`33d47c8c53cbdcf8115b498ebb7d1305eb546851`,
`34726f84a83426da6ee019c377fea8b7516368a9`,
`bb6c40cbe11892e5e1a0d658a7dd9386e65c658f`,
`b8966541e7abb61c9f790074b5d22d1950b700af`,
`7bba3de1014db737c835c696d6fd3a123a076f5f`,
`d3971b71295214b5556a7d720b0b647a27dabc86`,
`a6c7c40f6b578dbdd141d76bcb2350583abb3420`, and
`3234001efcd34b149d87ddece911734d50957cb0`.

The governance sub-batch processed all nine `docs/governance/` paths:
registered paths rose from 689 to 698, unmapped fell from 89 to 80, and
exclusions stayed zero. All nine retain unresolved requirement authority and
system/data ownership. Their historical declarations and access evidence do
not grant current deployment, live-funds or permission authority.

The database, policy-conformance, remediation and hosting-plan sub-batch
processed five of five paths: registered rose from 698 to 703, unmapped fell
from 80 to 75, and exclusions stayed zero. All five retain unresolved
requirement authority and system/data ownership. The credit allocation rule
remains proposed; historic plans and test claims do not authorize execution.

The first SW1 sub-batch processed eight of sixteen `docs/sw1/` paths (Railway
runbook and SW1-00 through SW1-09): registered rose from 703 to 711, unmapped
fell from 75 to 67, and exclusions stayed zero. All eight retain unresolved
requirement authority and system/data ownership; historical progress claims
are not current certification or permission for live action.

The second SW1 sub-batch processed the remaining eight of sixteen `docs/sw1/`
paths (persistent access, RC1–RC3, payment and application-access gates):
registered rose from 711 to 719, unmapped fell from 67 to 59, and exclusions
stayed zero. All eight retain unresolved requirement authority and system/data
ownership; historical readiness and activation claims are not present-host
proof or permission for this workstream.

The WFC-CONS-003 sub-batch processed all thirteen remaining paths in this
directory, including this matrix and the machine-readable register: registered
rose from 719 to 732, unmapped fell from 59 to 46, and exclusions stayed zero.
All thirteen retain unresolved requirement authority and system/data ownership;
self-inventory is not independent verification. Recovery and credit/financial
actions remain subject to separate authorization.

The first business-logic-v2 sub-batch processed nine of eighteen paths:
registered rose from 732 to 741, unmapped fell from 46 to 37, and exclusions
stayed zero. All nine retain unresolved requirement authority and system/data
ownership. The earlier A4 UC-08 policy-open record predates DEC-024's declared
supersession; the latter does not prove implemented qualification or live
authorization.

The second business-logic-v2 sub-batch processed the remaining nine of eighteen
paths: registered rose from 741 to 750, unmapped fell from 37 to 28, and
exclusions stayed zero. All nine retain unresolved requirement authority and
system/data ownership. The older external-services amendment's enrollment
sequence omits the later verify-before-provision decision declared in
BLV2-DEC-031 and AUTH-MEMBERSHIP-001; the policy owner must reconcile the
documents without treating this inventory as independent ratification.

The first consolidation sub-batch processed fourteen of twenty-eight paths
(BACKOFFICE through MONITORING_PROMPT): registered rose from 750 to 764,
unmapped fell from 28 to 14, and exclusions stayed zero. All fourteen retain
unresolved requirement authority and system/data ownership; historical hosted
evidence and proposed cutover steps do not authorize current live activity.

The second consolidation sub-batch processed the remaining fourteen of
twenty-eight paths: registered rose from 764 to 778, unmapped fell from 14 to
zero, and exclusions stayed zero. All fourteen retain unresolved requirement
authority and system/data ownership. The ruleset files are proposals, not
proof that protection is applied. Whole-tree path coverage is not independent
certification: non-file capabilities, orphan review, authority and ownership
remain unresolved and the strict gate must fail closed.

### Conservative orphan candidate reviews

The review-fix checker separates source-only public references from approved
reviews. At checkpoint `1487412a9c6e9cc4684e6223d0dc8b959d9c804c` on the 780-path inventory it reported 27 handlers with lexical public
references and 40 without them; all 67 handler reviews remain unresolved
without independent approval. These categories are heuristics, not proof of
reachability, retirement, or absence of other consumers. The CLI has no
configured approval verifier. The older 40-candidate reviews below remain
historical source observations, not closure of the other 27 reviews.

The follow-up checker rejects inert template/raw-text markup and nested
constant-false branches as lexical consumer evidence. An orphan review's
independent approval must bind the exact handler path, handler SHA-256 and route
in addition to the consumer source digest; a modified handler invalidates that
approval. No verifier or independent approvals were supplied. Source candidates
remain heuristic, and no new operational certification or retirement is implied.
Re-run the report at the current head for updated lexical candidate counts.

Two orphan candidates have additional source-backed reviews:
`api/membership-renewal-cron.js` and `api/offer-intent-purge.js` are each
called by their respective scheduled runner using an enabled-only GET to the
exact route. The conservative scanner does not recognize the runners'
`fetchImpl(new URL(...))` form, so both remain in its unresolved count; neither
source call proves scheduler deployment or execution. The other candidates
remain unresolved. No retirement decision is implied.

#### Orphan review: first ten candidates

Scoped source review at `7c4bbc3` searched literal route references in `public/`,
`scripts/`, `worker-app/`, `workers/`, `api/`, `config/` and `tests/`. These
are source observations, not proof of deployed ingress or an exhaustive consumer
search. Independent review and operational ownership remain unresolved for all
ten; none is approved for retirement or removed from the checker count.

| Candidate | Source observation | Open decision/evidence |
|---|---|---|
| `api/admin-broadcast.js` | `public/broadcast.js` calls the route through an `api` wrapper. | Verify intended consumer and independent authority before any activation. |
| `api/backoffice.js` | `public/backoffice.js` calls the route with a query string. | Verify intended consumer and current release evidence. |
| `api/cagd-enrollment.js` | `tests/node/j26-j30-policy-contracts.test.mjs` inspects the handler; no literal operational call was found in the scoped search. | Live deduction is withheld; legal and policy decisions and independent consumer evidence remain open. |
| `api/employee-membership-end.js` | `tests/node/employee-sponsored-membership-contract.test.mjs` inspects the handler; no literal operational call was found in the scoped search. | Establish intended consumer and accountable owner. |
| `api/employee-membership-sync.js` | The same contract test inspects the handler; no literal operational call was found in the scoped search. | Establish intended consumer and accountable owner. |
| `api/employee-session-lock.js` | `tests/node/sw1-employee-session-routes.test.mjs` imports the handler; no literal operational call was found in the scoped search. | Establish the intended sign-out consumer; test invocation is not operational evidence. |
| `api/fulfillment-plan-schedule.js` | `public/governed-fetch-extension.js` lists the route for its bridge; listing is not a call. | Establish a real consumer and release authorization; the handler denies production. |
| `api/household-activate.js` | `public/activate.html` contains a POST call. | Independently verify the consumer and activation policy. |
| `api/household-invite.js` | `public/household.html` contains a POST call. | Independently verify the consumer and invitation policy. |
| `api/item-credit-eligibility.js` | `tests/node/j26-j30-policy-contracts.test.mjs` inspects the handler; no literal operational call was found in the scoped search. | Credit policy and independent consumer evidence remain open; #189/#194 boundaries apply. |

#### Orphan review: candidates 11–25

The same bounded literal search was performed at `7c4bbc3`. Test references,
job configuration and repository call sites do not establish deployment or
authority. All fifteen remain unresolved in the independent checker.

| Candidate | Source observation | Open decision/evidence |
|---|---|---|
| `api/item-credit-receivables.js` | `tests/node/j26-j30-policy-contracts.test.mjs` inspects the handler; no literal operational call found in scope. | Credit policy and consumer evidence remain open; origination is withheld. |
| `api/item-credit-repayment.js` | `tests/node/credit-repayment-allocation.test.mjs` and the J26 policy test inspect the handler; no literal operational call found in scope. | Credit policy, allocation gaps and independent consumer evidence remain open. |
| `api/member-auth-challenge.js` | `public/member-auth.js` calls the route through `upstream`. | Verify the intended consumer and exact-release authentication evidence. |
| `api/member-auth-verify.js` | `public/member-auth.js` calls the route through `upstream`. | Verify the intended consumer and exact-release authentication evidence. |
| `api/member-number-recovery-start.js` | `public/member-auth.js` calls the route through `upstream`. | Verify intended recovery consumer and exact-release evidence. |
| `api/member-number-recovery-verify.js` | `public/member-auth.js` calls the route through `upstream`. | Verify intended recovery consumer and exact-release evidence. |
| `api/member-session-end.js` | `public/member-auth.js` calls the route through wrappers. | Verify intended sign-out consumer and exact-release evidence. |
| `api/membership-apply.js` | `tests/node/sw1-membership-apply.test.mjs` imports the handler; no literal operational call found in scope. | Reconcile enrollment sequencing and establish independent consumer evidence. |
| `api/membership-renewal-cron.js` | `scripts/run-renewal-cron.mjs` calls the route; `config/jobs.json` names it. | Verify scheduler deployment and authorized execution independently; a source call is not a run. |
| `api/membership-renewal-invoice.js` | `tests/node/membership-annual-invoice.test.mjs` references the handler; no literal operational call found in scope. | Establish intended consumer and current billing authority. |
| `api/membership-status.js` | `public/member-auth.js` and `public/auth.js` call the route through wrappers. | Verify intended consumer and current release evidence. |
| `api/membership-subscription-pay-sandbox.js` | `public/member-auth.js` calls the route through `upstream`. | Verify Preview-only consumer and independent payment evidence; no live payment is authorized here. |
| `api/membership-subscription-settle.js` | `tests/node/membership-subscription-settle.test.mjs` imports the handler; no literal operational call found in scope. | Establish intended consumer and verified settlement lineage. |
| `api/offer-intent-purge.js` | `scripts/run-offer-intent-purge.mjs` calls the route; `config/jobs.json` names it. | Verify scheduler deployment and retention authority independently; no purge is authorized here. |
| `api/offer-intent-summary.js` | `tests/node/offer-intent-summary.test.mjs` imports the handler; no literal operational call found in scope. | Establish intended consumer, privacy decision and accountable owner. |

#### Orphan review: candidates 26–40

The same bounded literal search was performed at `7c4bbc3`. All fifteen remain
unresolved in the checker pending independent evidence. These references do not
authorize provider calls, campaigns, configuration changes or deployment.

| Candidate | Source observation | Open decision/evidence |
|---|---|---|
| `api/offer-intent-verify.js` | `public/offer-intent.js` calls the route through `send`. | Verify intended consumer and privacy/retention authority. |
| `api/offer-intent.js` | `public/offer-intent.js` calls the route through `send`. | Verify intended consumer; interest is not a commitment. |
| `api/offer-view.js` | `public/offer-intent.js` calls the route through `send`. | Verify intended consumer and measurement/privacy authority. |
| `api/paystack-rehearsal.js` | `scripts/test-paystack-provider-rehearsal.mjs` contains a deployment-targeted rehearsal call. | A script is not evidence that it ran or that live transactions are authorized. |
| `api/preview-session.js` | `public/auth.js` calls the route through `originalFetch`. | Verify intended Preview consumer and exact-release isolation. |
| `api/process-payment-deadlines.js` | `tests/node/j22-j24-qualified-demand-policy.test.mjs` inspects the handler; no literal operational call found in scope. | Establish scheduler/consumer, authority and durable recovery evidence. |
| `api/product-request-survey.js` | `tests/node/business-logic-v2-a8-survey-noncommitment.test.mjs` imports and inspects the handler; no literal operational call found in scope. | Establish the UC-14 consumer; this is distinct from the acquisition Worker. |
| `api/promotion-compliance.js` | `public/governed-fetch-extension.js` lists the route for its bridge; listing is not a call. | Establish intended consumer and promotion authority. |
| `api/qualified-demand.js` | `tests/node/j22-j24-qualified-demand-policy.test.mjs` inspects the handler; no literal operational call found in scope. | Establish consumer and exact-release qualification/reversal evidence. |
| `api/support-case-transition.js` | `tests/node/business-logic-v2-a10-support-transition.test.mjs` inspects the handler; no literal operational call found in scope. | Establish intended support consumer and durable lifecycle evidence. |
| `api/support-case.js` | `tests/node/business-logic-v2-a10-support-case.test.mjs` inspects the handler; no literal operational call found in scope. | Establish intended support consumer and durable lifecycle evidence. |
| `api/system-service-settings.js` | `public/service-settings.js` contains route calls. | Verify intended consumer and independent configuration-control evidence; no mutation is authorized by this review. |
| `api/workforce-domains.js` | `public/workforce.js` calls the route through an `api` wrapper. | Verify intended consumer and independent authorization evidence. |
| `api/workforce-tasks.js` | `public/workforce.js` calls the route through an `api` wrapper. | Verify intended consumer and independent authorization evidence. |
| `api/workforce-teams.js` | `public/workforce.js` calls the route through an `api` wrapper. | Verify intended consumer and independent authorization evidence. |

### WFC-CONS-005A B02 — UI and route inventory (independent completion unresolved)

The pre-edit target was enumerated on B01 HEAD
`d5509206212ed214bf3263a7ae2926d5c69957ca`, against main
`21c081f9b1cdb31cd7add57001259f44207e74c9` / tree
`a55c80da0ffb4d8b6c8052b582df8dd0b4e46d85`. Main and the open heads #189,
#194, #191, #199, #163, #215, #216 and #217 were refreshed and match the
heads recorded above; #214 is draft at the B01 HEAD. They are inputs, not
merged authority. The precommit B02 measurement based on that HEAD includes
changes only to this document and the register; no new tracked paths are
introduced. The three paths absent
from pinned main are the previously reported #214 additions, not B02 additions.

**Primary manifest: 52 distinct file paths.** The 15 paths below were
source-reviewed and added in the first pass:

```text
config/routes.json
public/activate.html
public/entry-journey-guard.js
public/household.html
public/index.html
public/join.html
public/member-bridge.js
public/signin.html
public/site-nav.js
server/app.mjs
server/index.mjs
server/site-gate.mjs
worker-app/bridge.mjs
worker-app/mount.mjs
worker-app/server.mjs
```

The remaining **37 paths** were reviewed in the continuation. Their 34 new
file records were added and the three existing survey records retained:

```text
public/app.html
public/app.js
public/auth.js
public/backoffice.html
public/backoffice.js
public/broadcast.html
public/broadcast.js
public/catalog-admin.html
public/catalog-admin.js
public/employee-stepup-intent.js
public/employee-terminology.js
public/employee.html
public/employee.js
public/governed-fetch-extension.js
public/member-auth.js
public/member-links.js
public/member-shell.js
public/notifications.js
public/offer-intent.js
public/operator-fulfillment.html
public/operator-fulfillment.js
public/operator.html
public/owner-bootstrap.html
public/promotions.html
public/redeem-invite.html
public/service-settings.js
public/settings.html
public/ui-convergence.js
public/workforce.html
public/workforce.js
worker-app/crosswalk-review.mjs
worker-app/employee-access.mjs
worker-app/source/cloudflare/worker.js
worker-app/worker.mjs
workers/survey/src/admin.html
workers/survey/src/index.html
workers/survey/src/worker.js
```

CSS/assets are not in this executable page/script manifest and their
file-level dispositions remain for B06; the direct CSS URLs are reviewed
below. Dependencies and evidence cited by records do not thereby become B02
primary paths. No exclusions are applied. All 52 primary files have records;
no primary file IDs are omitted. The enumerated local route backlog from the
partial checkpoint is reviewed below, but independent route/integration
completeness and external ingress remain unresolved. **B03 inventory may
proceed by owner direction; this is not acceptance or Stage 2 authorization.**

The following **118 new non-file route IDs** were individually processed; all
have unresolved requirements and both owners unresolved:

```text
club-route-account                         club-route-account-delete
club-route-account-email                   club-route-account-logins
club-route-account-notify                  club-route-account-password
club-route-account-update                  club-route-admin-announcements
club-route-admin-audit                     club-route-admin-events
club-route-admin-items                     club-route-admin-items-csv
club-route-admin-members                   club-route-admin-sessions
club-route-announcements                   club-route-announcements-delete
club-route-announcements-save              club-route-confirm-email
club-route-crosswalk-confirm               club-route-crosswalk-review
club-route-employee-logout                club-route-employee-session
club-route-event-calendar-pattern          club-route-events
club-route-events-calendar                 club-route-events-delete
club-route-events-save                     club-route-forgot-api
club-route-forgot-page                     club-route-image-pattern
club-route-items-delete                    club-route-items-image
club-route-items-import                    club-route-items-save
club-route-items-vote                      club-route-login-api
club-route-login-page                      club-route-logout
club-route-me                              club-route-member-login-history-pattern
club-route-members-disable                 club-route-members-role-disabled
club-route-prices                          club-route-privacy
club-route-resend-verification             club-route-reset-api
club-route-reset-page                      club-route-session
club-route-session-check                   club-route-session-end
club-route-sessions-revoke                 club-route-signup-retired
club-route-unsubscribe                     club-route-verify-email
club-standalone-healthz                    club-standalone-root
club-standalone-router                     club-standalone-signup
club-worker-canonical-host-redirect
main-redirect-app-html                     main-redirect-index-html
main-redirect-register                     main-redirect-signup
main-route-activate                        main-route-app
main-route-apply                           main-route-backoffice
main-route-broadcast                       main-route-catalog-admin
main-route-employee                        main-route-household
main-route-join                            main-route-operator-fulfillment
main-route-promotions                      main-route-root
main-route-settings                        main-route-signin
main-route-workforce                       main-site-gate
survey-admin-approve-clean                 survey-admin-batch-csv
survey-admin-batches                       survey-admin-campaigns
survey-admin-campaigns-update              survey-admin-decide
survey-admin-demand                        survey-admin-demand-csv
survey-admin-offers                        survey-admin-offers-create
survey-admin-offers-survey                 survey-admin-orders-import
survey-admin-other-answers                 survey-admin-outreach-drafts
survey-admin-outreach-drafts-approve       survey-admin-outreach-drafts-create
survey-admin-outreach-drafts-handed-off    survey-admin-outreach-handoff-csv
survey-admin-outreach-preview              survey-admin-payouts
survey-admin-payouts-cancel                survey-admin-payouts-export
survey-admin-payouts-mark                  survey-admin-payouts-requeue
survey-admin-products                      survey-admin-products-save
survey-admin-queue                         survey-admin-reconfirm
survey-admin-results-csv                   survey-admin-scenario-save
survey-admin-summary                       survey-admin-suppress
survey-route-admin-page                    survey-route-config
survey-route-index-html                    survey-route-optout-api
survey-route-optout-page                   survey-route-root
survey-route-submit
```

There are no omitted IDs from this original 118-ID subset. It is not the
complete B02 route inventory: the continuation below adds 92 individual
standalone, direct-static and missing-target dispositions. The existing broad mount and
survey capability records do not substitute for route-level dispositions. In particular, the
mounted `/api/signup` interception returns 410, whereas the standalone
Worker contains separate signup logic; these are not interchangeable. The
main `/` serves `public/index.html`, while the standalone Worker also has
its own `/`; the mount explicitly does not claim `/`. These are source
boundaries, not proof either server is active.

#### Route-level continuation based on checkpoint `b055724`

The mount declares **51 exact paths and three patterns**; all 54 have
individual mounted-route records above. The following **43 exact paths and
three patterns** are also handled by the ported Worker and now have separate
**standalone-mode** dispositions. These are not additional mounted routes:

```text
/account                    /account/logins
/announcements              /events
/events.ics                 /forgot
/login                      /prices
/privacy                    /reset
/unsubscribe                /verify
/confirm-email              /admin/announcements
/admin/audit                /admin/events
/admin/items                /admin/items.csv
/admin/members              /admin/sessions
/api/account/delete         /api/account/email
/api/account/notify         /api/account/password
/api/account/update         /api/announcements/delete
/api/announcements/save     /api/events/delete
/api/events/save            /api/forgot
/api/items/delete           /api/items/image
/api/items/import           /api/items/save
/api/items/vote             /api/login
/api/logout                 /api/me
/api/members/disable        /api/members/role
/api/resend-verification    /api/reset
/api/sessions/revoke
^/events/\d+\.ics$          ^/img/\d+$
^/admin/members/\d+/logins$
```

The standalone club server invokes `worker-app/worker.mjs` directly rather
than using the mount's special intercepts, bridge or membership enforcement.
Its Worker handles `/` and its own `/api/signup`; these and the Worker host
redirect and standalone `/healthz` already had separate records. The direct
server does not install `__clubEmployee` or `__clubProtected`: absent an
embedding host that supplies the callbacks, administrative GET branches
that are reached fall through to 404 and authorized-only POST branches return
403 after applicable earlier checks. This is not a claim about a deployment or another
host's global state. Notably, standalone logout does not revoke canonical
member sessions, and standalone account deletion's coded last-admin branch
is inactive because `currentUser` selects `0 AS is_admin`.

The 40 tracked files directly under `public/` yield 38 direct static GET/HEAD
dispositions. `/index.html` and `/app.html` instead have existing permanent
redirect records: redirects precede static dispatch. The 38 include both
stylesheets, although they were not among the 52-file primary manifest.
Each static route has its own source path, potential actor and source
consumer; serving a page or script is not authentication or execution of its
subsequent requests. URL-encoded spellings, external ingress and untracked
or subsequently added assets are not attested by this exact-path inventory.

Further source link gaps are distinct from those 43 shared Worker paths:
standalone Worker navigation points to `/join`, `/signin` and `/employee`,
which reach its 404 fallback rather than main-server rewrites. Conversely,
the main-site pages and scripts link to `/account`, `/admin/crosswalk`,
`/login`, `/prices` and `/privacy`, which reach main static 404 when the
optional club mount is absent. Some links are conditional. Gate and
host-redirect precedence still apply, and external ingress could differ; none
of these observations establishes the live configuration.

The **92 new continuation IDs** are exactly:

```text
standalone-route-account                   standalone-route-account-delete
standalone-route-account-email             standalone-route-account-logins
standalone-route-account-notify            standalone-route-account-password
standalone-route-account-update            standalone-route-admin-announcements
standalone-route-admin-audit               standalone-route-admin-events
standalone-route-admin-items               standalone-route-admin-items-csv
standalone-route-admin-members             standalone-route-admin-sessions
standalone-route-announcements             standalone-route-announcements-delete
standalone-route-announcements-save        standalone-route-confirm-email
standalone-route-event-calendar-pattern    standalone-route-events
standalone-route-events-calendar           standalone-route-events-delete
standalone-route-events-save               standalone-route-forgot-api
standalone-route-forgot-page               standalone-route-image-pattern
standalone-route-employee-missing          standalone-route-join-missing
standalone-route-items-delete              standalone-route-items-image
standalone-route-items-import              standalone-route-items-save
standalone-route-items-vote                standalone-route-login-api
standalone-route-login-page                standalone-route-logout
standalone-route-me                        standalone-route-member-login-history-pattern
standalone-route-members-disable           standalone-route-members-role-disabled
standalone-route-prices                    standalone-route-privacy
standalone-route-resend-verification       standalone-route-reset-api
standalone-route-reset-page                standalone-route-sessions-revoke
standalone-route-signin-missing            standalone-route-unsubscribe
standalone-route-verify-email
main-route-account-unmounted               main-route-crosswalk-unmounted
main-route-login-unmounted                 main-route-prices-unmounted
main-route-privacy-unmounted
main-static-activate-html                  main-static-app-js
main-static-auth-js                        main-static-backoffice-html
main-static-backoffice-js                  main-static-broadcast-html
main-static-broadcast-js                   main-static-catalog-admin-html
main-static-catalog-admin-js               main-static-employee-html
main-static-employee-js                    main-static-employee-stepup-intent-js
main-static-employee-terminology-js        main-static-entry-journey-guard-js
main-static-governed-fetch-extension-js    main-static-household-html
main-static-join-html                      main-static-member-auth-js
main-static-member-bridge-js               main-static-member-links-js
main-static-member-shell-js                main-static-notifications-js
main-static-offer-intent-js                main-static-operator-fulfillment-html
main-static-operator-fulfillment-js       main-static-operator-html
main-static-owner-bootstrap-html           main-static-promotions-html
main-static-redeem-invite-html             main-static-service-settings-js
main-static-settings-html                  main-static-signin-html
main-static-site-css                       main-static-site-nav-js
main-static-styles-css                     main-static-ui-convergence-js
main-static-workforce-html                 main-static-workforce-js
```

The recovered survey Worker's `/api/admin/` dispatch has the following **32
named operations**, all now individually recorded above. It first
requires the shared admin token; the first 14 branches are not gated by a
GET-only check, while the remaining 18 require POST. This list is not proof
that these operations are active or authorized:

```text
/api/admin/summary                  /api/admin/queue
/api/admin/payouts                  /api/admin/results.csv
/api/admin/batch.csv                /api/admin/batches
/api/admin/products                 /api/admin/campaigns
/api/admin/demand                   /api/admin/offers
/api/admin/demand.csv               /api/admin/other-answers
/api/admin/outreach/drafts          /api/admin/outreach/handoff.csv
/api/admin/products/save            /api/admin/campaigns/update
/api/admin/offers/create            /api/admin/reconfirm
/api/admin/offers/survey            /api/admin/scenario/save
/api/admin/orders/import            /api/admin/suppress
/api/admin/outreach/preview         /api/admin/outreach/drafts/create
/api/admin/outreach/drafts/approve  /api/admin/outreach/drafts/handed-off
/api/admin/decide                   /api/admin/approve-clean
/api/admin/payouts/export           /api/admin/payouts/mark
/api/admin/payouts/requeue          /api/admin/payouts/cancel
```

Main configured rewrites and redirects have records, including the four API
aliases retained from B01. Survey `/`, `/index.html`, `/admin`,
`/api/config`, `/api/submit`, `/optout` and `/api/optout` have separate
records; unknown survey admin suffixes follow the Worker's fallback behavior
and are not claimed as supported operations. The B01 exact set comparison
reported zero overlaps with the 67 shallow API filenames; it does not prove
the absence of other collisions, external routing or consumers.

| Checker measure | Before B02 | Committed B02 partial | Continuation precommit | Total B02 change |
|---|---:|---:|---:|---:|
| Tracked paths / registered / excluded / unmapped | 778 / 77 / 0 / 701 | 778 / 126 / 0 / 652 | 778 / 126 / 0 / 652 | 0 / +49 / 0 / -49 |
| File requirement statuses: working baseline / unresolved | 3 / 74 | 3 / 123 | 3 / 123 | 0 / +49 |
| File owner fields unresolved | 154 | 252 | 252 | +98 |
| Non-file capabilities / unresolved capabilities | 11 / 11 | 129 / 129 | 221 / 221 | +210 / +210 |
| Non-file requirements: working baseline / unresolved | 1 / 10 | 1 / 128 | 1 / 220 | 0 / +210 |
| Non-file owner fields unresolved | 22 | 258 | 442 | +420 |
| Conservative orphan candidates / unresolved | 40 / 40 | 40 / 40 | 40 / 40 | 0 / 0 |

Working-baseline links are source evidence, **not ratification**; no new
ratified or proposed requirement or owner assignment is claimed. Documentation
coverage increased; executable behavior, runtime consumers and complete
non-file or external integration inventories are not established. All six
strict completeness conditions remain false, with zero structural checker
errors. The existing gate remains fail-closed.

#### Unresolved B02 decisions and source conflicts

* `public/household.html` says the beneficiary must activate with Google;
  `public/activate.html` and `api/household-activate.js` describe token-only
  activation. Separately, the invitation page requires `configured`,
  `provider` and `clientId` from `/api/auth-client-config`, while the
  current rewrite and `api/db-health.js` response do not provide those fields.
  This source pairing therefore stops before Google sign-in. Resolve the
  intended identity and household journey with the as-yet-unidentified
  requirement/policy decision authority; do not infer one from page copy.
  The same missing Google configuration fields are required by the
  employee, owner-bootstrap and authority-invitation pages and by
  `public/auth.js`; those client paths also need source-pairing review.
* `public/join.html` links to `/?auth=member` for sign-in/payment continuation,
  but `public/index.html` and its `public/site-nav.js` do not process that
  query. Whether another intended continuation exists, and the certified
  payment journey, remain unresolved; the link is not evidence of payment.
* `public/signin.html` links to `/login`, claimed only by the optional club
  mount in the main server. Site password, Google, member session, and club
  cookie mechanisms must not be conflated. The source does not establish
  which environment is deployed, active or authorized.
* `public/app.js` contains commerce and operator calls, but `public/app.html`
  loads `public/member-shell.js` instead. A local wiring test asserts this
  absence. Other consumers and retirement authority remain unknown; absence
  from this page is not a deletion decision.
* In the ported Worker, `currentUser` selects `0 AS is_admin`, so the
  last-admin check inside account deletion is inactive for that returned
  user; it is not represented as an effective safeguard. For mounted logout,
  the mount can revoke sessions before delegation, but malformed JSON may
  return 400 before the Worker reaches cookie clearing. The register records
  both boundaries without assuming successful logout or deletion.
* System/data owners, current client populations, authoritative requirement
  mappings and route/integration inventory attestations remain unverified.
  The independent evidence verifier and trust-root design remains an owner
  decision and independent-review item, not self-approval.

#### Local validation and limitations

Node `v22.23.5`; commands ran as precommit measurements based on B01 HEAD
with the B02 documentation changes, **not on an exact committed B02 head**:

* `/usr/local/bin/node --test tests/node/feature-dispositions.test.mjs tests/node/site-gate.test.mjs tests/enrollment-wiring.test.mjs tests/node/j14-household-beneficiary-contract.test.mjs`:
  41 passed, 0 failed, 0 skipped.
* `/usr/local/bin/node --test tests/broadcast-ui-wiring.test.mjs tests/fulfillment-release-wiring.test.mjs tests/offer-intent-ui-wiring.test.mjs tests/workforce-ui-wiring.test.mjs tests/node/entry-journey-j1-j2.test.mjs tests/node/ui-auth-convergence.test.mjs tests/node/ui-guest-shell.test.mjs tests/node/ui-member-links.test.mjs tests/node/ui-no-internal-copy.test.mjs tests/node/ui-preview-privilege-boundary.test.mjs tests/node/ui-source-backlog.test.mjs`:
  42 passed, 0 failed, 0 skipped.
* The first test command above with `tests/node/club-bridge.test.mjs`
  additionally included: 41 passed, 1 test file failed to load because `pg` was absent,
  0 skipped. The bridge suite requires a PostgreSQL connection allowed to
  create and drop a scratch database; no database was accessed or provisioned.
* The survey characterization test was not run; its loader creates temporary
  files with `mkdtempSync`. The `site-gate.test.mjs` run used temporary files.
  No assertion about PostgreSQL availability or survey runtime behavior follows.
* `PATH=/usr/local/bin:/usr/bin:/bin npm run features:check`: exit 1 as
  expected for incomplete coverage; the report has zero structural errors.
* No CodeQL run for these documentation-only edits; no Actions approval,
  hosted verification or independent review is claimed.

For the continuation based on `b055724`, Node `v22.23.5` and npm `10.9.9`
were used against the documentation changes before a continuation commit:

* `/usr/local/bin/node --test tests/node/feature-dispositions.test.mjs tests/enrollment-wiring.test.mjs tests/node/j14-household-beneficiary-contract.test.mjs tests/broadcast-ui-wiring.test.mjs tests/fulfillment-release-wiring.test.mjs tests/offer-intent-ui-wiring.test.mjs tests/workforce-ui-wiring.test.mjs tests/node/entry-journey-j1-j2.test.mjs tests/node/ui-auth-convergence.test.mjs tests/node/ui-guest-shell.test.mjs tests/node/ui-member-links.test.mjs tests/node/ui-no-internal-copy.test.mjs tests/node/ui-preview-privilege-boundary.test.mjs tests/node/ui-source-backlog.test.mjs`:
  75 passed, 0 failed, 0 skipped. The site-gate and survey characterization
  suites were not rerun; they create temporary files.
* Two inline Node probes made 18 standalone Worker branch assertions without
  a database or employee callback and 19 local main-server static/redirect
  assertions; all passed. These do not replace database-backed, hosted or
  authorized-employee testing.
* `PATH=/usr/local/bin:/usr/bin:/bin npm run features:check`: exit 1 for
  incomplete coverage, with zero structural errors. PostgreSQL-backed club
  tests were not run; `pg` was absent in the earlier attempt and no scratch
  database was provisioned. No CodeQL, hosted Actions approval or independent
  verification is claimed for this documentation continuation.

### WFC-CONS-005A B06 — tests, assets and release records (documents pending)

The subsequent traceability sub-batch processed six of the 93 previously
unmapped `docs/traceability/` paths: `J26-J29-ratified-policy-2026-09-19.md`
and the SW0-03 through SW0-07 slice mappings. The first declares owner
ratification; independent verification is unresolved. The other five are
historical slice records, not current operational proof. All six have unresolved
requirement authority and system/data ownership. Registered paths moved from
582 to 588; excluded stayed 0; unmapped moved from 196 to 190. Non-file
capabilities remain 232 unresolved and orphan candidates 40 unresolved.

A second sub-batch processed eight more historical records, SW0-07A, SW0-07B,
SW0-08 through SW0-11, SW0-11A and SW0-12: 14/93 traceability paths are now
registered. Registered paths moved from 588 to 596 and unmapped from 190 to
182; no exclusion, capability or orphan count changed. All eight requirement
authorities and system/data owners remain unresolved. SW0-07A corrects the
invariant-ID interpretation in SW0-06 and SW0-07; neither original record was
deleted. The correction does not itself establish current operational proof.

A third sub-batch processed eight records: SW0-12B through SW0-12E, SW0-RC1,
SW0-RC1A, SW0-RC1B and SW0-RC2. This brings traceability coverage to 22/93.
Registered paths moved from 596 to 604 and unmapped from 182 to 174; excluded
remained zero, capabilities 232 unresolved and candidates 40 unresolved.
All eight requirement authorities and system/data owners remain unresolved.
Historical bounded review verdicts are not current production authorization.

A fourth sub-batch processed SW0-RC2A, the three SW0-RC2B records, SW0-RC2C,
SW0-RC3, SW0-RC3A and SW0-RC3R: 30/93 traceability paths. Registered paths
increased from 604 to 612, unmapped decreased from 174 to 166 and excluded
remained zero; 232 capabilities and 40 candidates remain unresolved. All eight
requirements and owners remain unresolved. The RC3 historical NO_GO and the
subsequent bounded rereview are distinct from present-day acceptance, and the
separate legal title/risk policy gate must not be inferred resolved.

A fifth sub-batch processed the eight SW1-01 through SW1-07 records, including
SW1-04A: 38/93 traceability paths. Registered paths increased from 612 to 620,
unmapped decreased from 166 to 158 and excluded remained zero; 232 capabilities
and 40 orphan candidates remain unresolved. All eight requirement authorities
and system/data owners remain unresolved. The records describe bounded pilot
evidence, not current live operation or authorization.

A sixth sub-batch processed SW1-08, SW1-08B, SW1-09 and the SW1-RC1
falsification review: 42/93 traceability paths. Registered paths increased from
620 to 624 and unmapped decreased from 158 to 154. Excluded remained zero;
232 capabilities and 40 candidates remain unresolved. All four requirements
and owners remain unresolved. Historical review and CI claims apply only to
the recorded earlier head, not this register.

A seventh sub-batch processed the RC2 backup/restore, HTTP authorization, initial
gap register, integrated preview rehearsal and communications records: 47/93
traceability paths. Registered paths increased from 624 to 629 and unmapped
decreased from 154 to 149. Exclusions remain zero; 232 capabilities and 40
candidates remain unresolved. All five requirements and owners are unresolved;
historical preview and recovery claims are not present-day operational evidence.

An eighth sub-batch processed the RC2 incident runbook, three provider-candidate
and test-evidence records, and privacy-retention evidence: 52/93 traceability
paths. Registered paths increased from 629 to 634 and unmapped decreased from
149 to 144. Exclusions remain zero; 232 capabilities and 40 candidates remain
unresolved. All five requirements and owners remain unresolved. Dated test-mode
payment evidence does not authorize live funds or establish current provider
state; legal retention interpretation was not claimed by the privacy record.

A ninth sub-batch processed ten RC2/RC3 security, title/risk, review, trigger
and provider evidence paths: 62/93 traceability paths. Registered paths rose
from 634 to 644; unmapped fell from 144 to 134; exclusions remain zero.
All ten requirements and owners remain unresolved. The remaining 103
non-traceability documentation paths are reserved and were not classified.

A tenth sub-batch processed eleven RC3 post-merge, identity, rollback and
payment-readiness records: 73/93 traceability paths. Registered paths rose
from 644 to 655; unmapped fell from 134 to 123; exclusions remain zero.
All eleven requirements and owners remain unresolved. Historical readiness
and trigger records do not authorize a present-day action.

An eleventh sub-batch processed ten historical production-access and review-debt
records: 83/93 traceability paths. Registered paths rose from 655 to 665;
unmapped fell from 123 to 113; exclusions remain zero. All ten requirements
and owners remain unresolved. Historical activation and remediation claims are
not evidence of present deployment, authorization or conformance.

A twelfth sub-batch processed the eight Wave 2 UI documents and the two
traceability index files: 93/93 traceability paths. Registered paths rose from
665 to 675; unmapped fell from 113 to 103; exclusions remain zero. All ten
requirements and owners remain unresolved. The historical rescan and defect
register differ on the active use of `public/auth.js`; the latter flags the
older non-loaded claim as stale. No deletion follows from either record.
The former reservation on the other 103 paths was subsequently released by
the owner; see the acquisition sub-batch below.

The acquisition sub-batch processed all six `docs/acquisition/` paths: registered
paths rose from 675 to 681, unmapped fell from 103 to 97, and exclusions stayed
zero. The six records retain unresolved requirement authority and system/data
ownership. `DESIGN.md` proposes no separate outreach application, while
`REGISTERS.md` records later owner direction for a separate interface under
DEC-CAI-09. The decision owner must reconcile the texts; neither is evidence of
an active interface or permission to send. The existing CAI-R01 eligibility
versus DEC-CAI-01 architecture-reference conflict also remains unresolved.

The policy sub-batch processed all three `docs/policies/` paths: registered
paths rose from 681 to 684, unmapped fell from 97 to 94, and exclusions stayed
zero. The records distinguish documents' own ratification declarations from
independently verified authority, and retain unresolved requirement and owner
fields. The title/risk policy expressly leaves legal and production evidence
gates open; offer interest remains a proposed non-commitment.

The agent work-order sub-batch processed all five `docs/agents/` paths:
registered paths rose from 684 to 689, unmapped fell from 94 to 89, and
exclusions stayed zero. All five retain unresolved requirement and owner
fields. Their historical implementation or active-status claims do not
establish current-head conformance or expand financial or production authority.

Processed 263 of 459 remaining paths: 203 test files, 45 JSON release records,
one release warning note, and 14 canon, constitution, stylesheet and
README/provenance files. Registered paths moved from 319 to 582; excluded stayed
0; unmapped moved from 459 to 196.

Method limit: test entries are extracted per file (declared titles, referenced
tracked files and runner selection). Assertions were not individually reviewed,
and database access through helpers was not traced. Release record entries
restate recorded status; it is not current runtime proof.

Findings for owner review:

- The eight `tests/e2e` suites have a tracked CI workflow run only for pull
  request 186. Some are also copied into the hosted certification runner.
- The root `README.md` still describes an early slice.
- No tracked code reads `canon/derived.json` or `canon/open-items.json`.

Remaining after that earlier sub-batch: 196 unmapped paths under `docs/`. Each needs to be read to
classify ratified, proposed or historical authority, and the UC and acquisition
matrix refresh depends on that reading. List them with `npm run features:report`.

### WFC-CONS-005A B05 — configuration, jobs, workflows, scripts and integrations

Processed 60/60 manifest paths: 58 new entries plus the two
`ops/jobs/*.railway.json` files registered earlier. Registered paths moved from
261 to 319; excluded stayed 0; unmapped moved from 517 to 459; capabilities 228
to 232; orphan candidates stayed 40. Owners and requirement authority are
unresolved. Evidence is tracked source only: run history, repository protection
settings, hosted variables and provider state were not inspected.

Findings for owner review (no workflow, script or configuration changed):

- `conformance.yml` runs the J20 database check only for one named branch, and
  its deployment-status steps run only for named older branches.
- The browser regression workflow runs only for pull request 186, so it gives no
  general browser regression cover.
- Several workflows still target the earlier hosting provider. They are recorded
  as RETIRE-CANDIDATE or CONTAIN; nothing was disabled or removed.
- Scheduled job files are prepared, without evidenced activation.

### WFC-CONS-005A B04 — database, migrations, recovery and durability

Processed 67/67 manifest paths: 66 new entries plus
`workers/survey/schema/0001_baseline.sql`, already registered earlier and not
duplicated. Registered paths moved from 195 to 261; excluded stayed 0; unmapped
moved from 583 to 517; capabilities 226 to 228; orphan candidates stayed 40.
All new entries have unresolved requirement authority and system/data owners.

Method limit: SQL entries rest on a statement inventory (created and altered
objects, writes, triggers) and a name-based consumer search. Function and
constraint bodies were not all behaviorally verified, and the consumer search
does not see dynamic or external use.

Findings for owner review (no schema, code or infrastructure changed):

- `scripts/migrate.mjs` applies migrations in filename order and rejects a
  changed applied file. Numeric prefixes 012, 020, 021, 022 and 027 repeat.
  Applied files are retained even where their tables appear superseded.
- No code reference was found for the tables of
  `012_membership_business_logic_v2` or `013_membership_shopping_credit_accounting`.
- Current routes use tables named `preview_*`.
- The PostgreSQL durability and communications package adapters have no
  evidenced API or job consumer, while routes use overlapping tables directly.
- [Operational gaps](../consolidation/OPERATIONAL_GAPS.md) records an open Live
  backup schedule gate. It was not re-verified. Restore tooling and tests are
  not proof of a deployed restore.
- The two D1 SQL files under `worker-app/source/cloudflare` are recorded as
  historical (ARCHIVE); nothing was moved or deleted.

### WFC-CONS-005A B03 — domain packages, shared libraries and financial logic

**Manifest (69 paths, 69 processed):** `git ls-files packages lib`, excluding
`packages/durability/`, `packages/db/`,
`packages/communications/src/postgres.ts`,
`packages/pilot-payments/src/paystack-live-postgres.ts` and
`lib/offer-intent-db.js`. Those excluded paths belong to B04 and remain
unregistered. That is 26 `lib` modules and 43 package sources.

| Measure | Before B03 | After B03 |
| --- | ---: | ---: |
| Registered paths | 126 | 195 |
| Excluded paths | 0 | 0 |
| Unmapped paths | 652 | 583 |
| Non-file capabilities (all unresolved) | 221 | 226 |
| Orphan candidates (all unresolved) | 40 | 40 |

Dispositions for the 69 paths: 53 KEEP, 9 CONTAIN, 3 CONSOLIDATE, 3
RETIRE-CANDIDATE and 1 REPAIR. KEEP retains source; it is not evidence of
runtime activation. Every entry has `Unresolved` requirement authority, system
owner and data owner. 26 entries have no matrix journey.

**Runtime reach (static relative imports only).** API handlers import
`packages/authority/src/hierarchy`, `packages/paystack-rehearsal` and
`packages/pilot-payments/src/paystack`, which bring in their own dependencies.
The pilot application, catalog, checkout, fulfillment, inventory, economics,
remedy and operations composition has no static API or server entry point.
Its tests exercise a domain model, not the behaviour of the deployed routes.
Dynamic and external consumers are not excluded.

**Business capability coverage**

| Capability | Source evidence | Gap |
| --- | --- | --- |
| Grocery discovery and consent | `lib/offer-intent-policy.js`, catalog packages | Retention values are not ratified |
| Demand and commitment | demand, catalog/commitment, `lib/qualified-demand-policy.js` | Separate domain and route implementations |
| Offer economics and savings | economics, pilot-member-economics | No runtime entry point for the package model |
| Procurement | governance decision ledger only | MISSING: UC-19, UC-20, UC-21 |
| Payment and refund | pilot-payments, remedy, resolution | Live payment stays contained |
| Fulfillment | fulfillment, inventory, lineage | No physical operation evidence |
| Repeat buying | none found | MISSING: no matrix journey |
| Email verification challenge | delivery module rejects email | MISSING |

**Financial invariants to preserve:** restricted member prepayment is not
earned revenue or unrestricted capital; paid value stays member-owned at the
payment deadline with no penalty or deduction; performed plus remedied quantity
cannot exceed committed quantity; savings are net of mandatory charges and
refunds; one annual invoice exists per primary membership and year.

**Conflicting definitions (owner decisions; none resolved here)**

1. `lib/member-access-policy.js` uses `ENDED`;
   `lib/membership-eligibility-policy.js` uses `TERMINATED`.
2. `packages/governance/src/operator-authority.ts` defines a second role and
   grant model beside `packages/authority`.
3. `packages/membership/src/credits.ts` issues a fee-equal spending credit that
   is not ratified. The #189/#194 decision boundary is unchanged.
4. Runtime and package membership eligibility rules differ.
5. Decide whether the unwired pilot packages are a reference model to retain or
   should become the route implementation.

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

## Enterprise recovery disposition overlay — 2026-12-30

The merged #214 register is the 780-path working inventory. [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) is the standing requirement, source reuse, work-package and closure matrix for M05. Add #220's four proposed new file dispositions only through its reviewed branch; do not duplicate them or declare completeness of orphan/owner validation. Old member workspace retained at /app; old public/app.js/auth.js/workforce.js are separate historical candidates, not proof of a second production route. Preserve canonical member and employee authorities, legacy account/media/calendar compatibility, catalog/inventory and checkout/settlement primitives. Any disappearance or deletion requires actual old/new behavior and dependency proof; unknown stays unresolved. Refresh authoritative requirement, route/method, data writer, owners/consumers, disposition, test level and exact head in existing machine-readable register when changes land.
