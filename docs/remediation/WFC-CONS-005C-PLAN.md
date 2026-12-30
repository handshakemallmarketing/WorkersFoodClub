# WFC-CONS-005C: capability registry plan

## Status and baseline

Stage 1 only: this is a static inventory and proposal, not an authoritative
feature register, authorization decision, implementation, or evidence of
production activation or an exploitable path. Main was
`21c081f9b1cdb31cd7add57001259f44207e74c9` when checked; the working branch
started from that commit. Issue #201 and its draft PR #214 are still open;
the register is not independently accepted. Stage 2 is blocked until it is
accepted and available. Then reconcile against that exact accepted baseline
and re-inventory main and open PRs before implementing anything.
Draft PR #216 carries this Stage 1 plan; it is not an acceptance or
completion record.

PR #189 covers payment-evidence immutability; draft PR #194 builds on it and
requires credit-rule ratification. Neither establishes approval for credit,
payroll, or other production mutations. Coordinate with their owners and
reconcile their accepted changes; do not make competing financial changes.
Also respect the separate scope of #191, #199 and #163. No owner, consumer,
scope, environment, or activation state below should be inferred from a
filename or UI link.

## Registration inventory

`server/index.mjs` loads `config/routes.json` and optionally mounts the club
extension. `server/app.mjs` snapshots the immediate `.js` filenames in
`api/` at startup, rewrites exact paths, checks the API environment and site
gate, gives the extension first refusal, then dynamically imports a matching
API file. There is no central route/method capability registration in that
dispatch. Individual handlers may enforce their own methods and policies.
The inventory below describes entry points, not proof of their reachability or
authorization.

### Filesystem handlers

At the baseline there are 67 immediate `api/*.js` files. Each name below maps
to `/api/<name>` under the Node server; grouping is for inventory only and
does not assert a scope or disposition:

| Inventory group | Handler names |
| --- | --- |
| Fulfillment and orders | `accept-fulfillment`, `fulfillment-plan-schedule`, `fulfillment-ready`, `fulfillment-release-code`, `fulfillment-release-redeem`, `member-orders`, `operator-orders` |
| Authority and employee | `authority-directory`, `authority-invite-cancel`, `authority-invite-redeem`, `authority-invite`, `authority-revoke`, `employee-membership-end`, `employee-membership-sync`, `employee-session-lock`, `employee-session`, `owner-bootstrap` |
| Membership and household | `cagd-enrollment`, `enrollment-verify-complete`, `enrollment-verify-start`, `household-activate`, `household-invite`, `membership-application-decide`, `membership-apply`, `membership-fee-settings`, `membership-renewal-cron`, `membership-renewal-invoice`, `membership-status`, `membership-subscription-pay-sandbox`, `membership-subscription-settle` |
| Member identity and communications | `member-auth-challenge`, `member-auth-verify`, `member-notifications`, `member-number-recovery-start`, `member-number-recovery-verify`, `member-session-end` |
| Financial and sandbox | `authorize-refund`, `commit-sandbox`, `complete-refund`, `item-credit-eligibility`, `item-credit-receivables`, `item-credit-repayment`, `pay-sandbox`, `paystack-rehearsal`, `process-payment-deadlines` |
| Catalog, demand and promotions | `catalog-admin`, `catalog-offers`, `member-offers`, `offer-intent-purge`, `offer-intent-summary`, `offer-intent-verify`, `offer-intent`, `offer-view`, `product-request-survey`, `promotion-compliance`, `promotions`, `qualified-demand` |
| Administration and other | `admin-broadcast`, `backoffice`, `db-health`, `preview-session`, `support-case-transition`, `support-case`, `system-service-settings`, `workforce-domains`, `workforce-tasks`, `workforce-teams` |

This snapshot excludes nested files and other extensions because the current
Node discovery does; future completeness checks must detect newly introduced
entry-point mechanisms rather than silently treating that exclusion as policy.

### Other entry points and dispatch

* `config/routes.json` defines page rewrites and four API aliases
  (`/api/build-info`, `/api/auth-readiness`, `/api/auth-client-config`,
  `/api/identity-subject`) to `/api/db-health` with different query probes.
  Record both the external route and effective target/probe, including direct
  target access. Its compatibility redirects are `/signup` and `/register`
  to `/join`, `/index.html` to `/`, and `/app.html` to `/app`.
  `lib/route-compat.js` limits these redirects to GET/HEAD, validates
  destinations, excludes sensitive path categories and handles query strings.
  Rewrites, redirects and any route collisions need explicit inventory, not
  assumed equivalence of their policies.
* `server/site-gate.mjs` handles `/_site-gate` and exempts the two scheduler
  paths from the preview password gate; exemption is not scheduler
  authorization. In production the site gate returns immediately and is not
  an access control. Non-API static files are served for GET/HEAD from
  `public/`. These surfaces must be accounted for even if their eventual
  registry model differs from API capabilities.
* `worker-app/mount.mjs` claims its `EXACT` set and three patterns
  (`/events/<digits>.ics`, `/img/<digits>`, and
  `/admin/members/<digits>/logins`) when enabled. Categories include public
  pages and email links; member account, events and announcements; admin
  pages and mutations; club/member and employee session bridges; crosswalk;
  and legacy signup, which returns 410 at `/api/signup` in this mount. The
  exact paths in that file are the enumeration to reconcile, not just these
  categories.
  The mount dispatches some paths itself and delegates others to
  `worker-app/worker.mjs`, which also emits response-level redirects,
  including a hostname-based `www.workersfoodclub.com` to apex redirect. Inventory
  methods, patterns, HEAD handling and redirects for both layers, and test
  extension enabled and disabled. Mount initialization can run migrations;
  use isolated synthetic fixtures, never a live database.
* `config/jobs.json` declares `/api/membership-renewal-cron` and
  `/api/offer-intent-purge`; `ops/jobs/` contains prepared scheduler configs and
  runner commands. The declarations explicitly do not schedule the jobs.
  Model the scheduler entry, runner, target, authentication and activation
  separately, without assuming a service is active.
* `workers/survey/src/worker.js` has its own fetch router, including public
  configuration/submission/opt-out and administrative routes; it is not
  discovered by the Node API scan. Its deployment relationship and ownership
  need reconciliation with the survey workstream. Likewise, review the
  standalone club worker entry separately from the Node mount; do not assume
  the two have identical externally exposed paths. In particular, the
  standalone worker contains a signup handler as well as login and forgot
  handlers; the mounted signup 410 is not a standalone disposition.

The top-level HTML files and rewrite sources at this baseline are:

| Static file | Rewrite source(s), if any |
| --- | --- |
| `activate.html`, `app.html`, `backoffice.html`, `broadcast.html` | `/activate`, `/app`, `/backoffice`, `/broadcast` respectively |
| `catalog-admin.html`, `employee.html`, `household.html` | `/catalog-admin`, `/employee`, `/household` respectively |
| `index.html` | `/` via static fallback |
| `join.html` | `/join`, `/apply` |
| `operator-fulfillment.html`, `promotions.html`, `settings.html`, `signin.html`, `workforce.html` | `/operator-fulfillment`, `/promotions`, `/settings`, `/signin`, `/workforce` respectively |
| `operator.html`, `owner-bootstrap.html`, `redeem-invite.html` | None |

Direct GET/HEAD file paths also reach the static fallback, except
`/index.html` and `/app.html`, which first redirect to `/` and `/app`.
The extension and site gate can affect dispatch; listing a file does not
assert access or authorization.

`lib/app-environment.js` recognizes only `preview` and `production`.
`lib/application-auth.js` has distinct preview, member-session and production
OIDC/binding paths; `lib/production-access-policy.js` additionally requires
the production access flag and matching full commit SHAs in production.
These controls apply where called; the inventory does not imply they guard
every entry point. Navigation visibility is not authorization.

## Proposed manifest contract (not yet implemented)

Use explicit records at the externally reachable route **and method** level,
including patterned mount paths, aliases/rewrites, redirects, jobs and
non-HTTP triggers. A candidate schema, subject to the accepted register and
owner review:

| Field | Proposed meaning |
| --- | --- |
| `id`, `kind`, `source` | Stable unique capability ID; handler, mount, rewrite, redirect, static/gate, job or separate worker; implementation and evidence references. |
| `entry` | External path or unambiguous bounded pattern, method(s), host/mount and matching precedence; for jobs, trigger and runner. Record aliases and effective destination/probe separately. |
| `environment` | Explicit allowed environments and any mount/feature prerequisites; unknown or absent is denied. |
| `scope` | Actor class and required scope/policy reference, including explicit public or scheduler authentication where applicable; not inferred from navigation. |
| `effect` | Read, mutation, redirect or other effect, per method and environment. A read disposition never authorizes a write. |
| `disposition`, `activation` | Explicit supported, unsupported/retired, or pending disposition and per-environment activation decision with evidence. Pending, missing or unapproved must fail closed; an unsupported route is not an authorized read route. |
| `owner`, `consumer`, `policy` | Accountable role/owner, known caller or journey, and ratified policy/requirement reference. Mark unresolved explicitly, never invent approval. |
| `evidence` | Source, tests, decision and accepted-register references with baseline SHA; no secrets, customer data or sensitive proof. |

Proposed enforcement: startup/build validation rejects duplicate, ambiguous,
incomplete or conflicting records, unknown environments and unregistered
entry points; request-time dispatch denies anything without an explicit
approved route/method/environment disposition. It must not bypass existing
handler authentication, actor binding, production SHA controls, site gate or
scheduler checks. Decide failure responses and rollout compatibility with
owners before implementation; do not silently enable or disable existing
interfaces. Enumerate direct paths as well as rewritten paths and check mount
precedence so an alias, pattern or extension cannot bypass a policy.

## Proposed compatibility and negative test matrix

All tests use isolated synthetic identities, data, environments and service
fakes; assert status **and absence of side effects**, not status alone. Exact
expected responses and supported routes require the accepted register.

| Area | Cases and intended assertions |
| --- | --- |
| Completeness/default deny | Compare discovered handler files, route config, mount exact paths/patterns, gate/static entry points, job declarations and separately deployed worker routers to records. Add an unregistered synthetic handler, mount path and trigger: validation or dispatch fails closed. Detect duplicates, overlapping patterns, aliases, and stale records. |
| Environments/activation | Missing, malformed and unapproved environment, including mounted `/api/` paths; disabled/pending capability; preview versus production; production flag off, missing/malformed/mismatched SHA and stale authorization. Deny without effects; separately verify approved synthetic cases. |
| Actors and freshness | Anonymous, member, employee, operator and scheduler in wrong roles/scopes; cross-member access; expired/revoked session or binding; stale employee authority; invalid scheduler credentials. Deny without leakage or fallback to a different credential type. |
| Method/effect | For each route/environment, test allowed method and mismatches, including GET/HEAD, POST and unsupported methods. Authorized reads continue while adjacent deferred writes remain denied; do not equate unsupported with read-only. |
| Compatibility | Exercise public, member, employee and scheduler journeys that the accepted register validates, including existing preview simulated journeys, member-session read restrictions and production binding. Preserve response contracts and assert no added production authority. |
| Dispatch boundaries | Test direct target and all aliases/probes, query collisions, extension on/off, mount pattern boundaries and overlap precedence. Check compatibility redirects GET/HEAD only and their 308 status, preserved safe queries, excluded paths and unsafe destinations; cover extension response redirects, the hostname redirect, and mounted versus standalone signup. |
| Deferred mutations | For every deferred financial/payroll capability, test each relevant actor, environment and method with synthetic fixtures; verify no database, queue or external-provider mutation on denial. Review #189/#194 interactions privately without duplicating their changes. |
| Jobs | Test job runner authentication, wrong method, disabled/unapproved execution, repeat/concurrent behavior and failure handling without triggering a real scheduler. |

Existing reference tests include `tests/node/club-mount.test.mjs`,
`tests/node/preview-member-session-auth.test.mjs`,
`tests/node/sw1-rc3-application-auth.test.mjs`,
`tests/node/sw1-production-access-v2.test.mjs` and
`tests/node/production-authorization-boundary.test.mjs`. They do not establish
manifest completeness or replace the proposed integrated matrix. Repository
commands are in `package.json`, including `test:kernel` and `conformance`;
use focused existing tests first, then full appropriate conformance at Stage 2.
Do not run live rollback probes as part of this work.

## Stage 2 gates and unresolved decisions

1. Obtain independent acceptance of #201 and its authoritative register;
   reconcile its exact commit and refresh all inventory and related PRs.
2. Resolve route-level ownership, consumers, environment/method dispositions,
   pattern overlap, static/worker boundary and policy references with decision
   owners. Unknowns remain blocked, not implicitly approved.
3. Add failing synthetic regression tests before changes where applicable;
   implement and validate the registry and defense-in-depth without changing
   production activation or approved access. Coordinate financial boundaries
   with #189/#194.
4. Run full appropriate conformance on the exact candidate commit. Arrange
   independent review with isolated fixtures and record evidence in the
   parent register; sensitive findings go only to an approved private channel.
   Stage 1 alone does not satisfy acceptance, authorize merge or deployment,
   or close #203.
