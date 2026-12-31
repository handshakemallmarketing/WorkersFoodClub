# WFC-CONS-005C: capability registry plan

## Status and baseline

This document began as the Stage 1 inventory at main
`21c081f9b1cdb31cd7add57001259f44207e74c9`. Owner continuation comment
`8239108296` released bounded Stage 2 source/test work after #214 merged and
#201 closed. The branch has been reconciled with accepted main
`bfe8a032e366fd3fef645fc5fddce7d45aab8f8d`. That register is an implementation
baseline, not independent certification, policy ratification, operational
readiness or production activation. Its requirements, route reviews,
integration/orphan evidence and ownership remain unresolved where marked;
this plan and registry do not resolve them. Draft PR #216 remains incomplete
pending exact-head evidence and independent review.

PR #189 covers payment-evidence immutability; draft PR #194 builds on it and
requires credit-rule ratification. Neither establishes approval for credit,
payroll, or other production mutations. Coordinate with their owners and
reconcile their accepted changes; do not make competing financial changes.
Also respect the separate scope of #191, #199 and #163. No owner, consumer,
scope, environment, or activation state below should be inferred from a
filename or UI link.

## Registration inventory

`server/index.mjs` loads `config/routes.json` and optionally mounts the club
extension. At the accepted main baseline, `server/app.mjs` snapshots
immediate `.js` filenames in `api/`, rewrites exact paths, checks the API
environment and site gate, gives the extension first refusal, then imports a
matching API file; it had no central route/method registration. This branch
adds the registry check before extension or API handler dispatch. Individual
handlers remain responsible for their existing authorization and effects.
The inventory below describes entry points, not proof of reachability or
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

The following source scan records literals compared with `req.method` or
`request.method` in each
handler. These are method-branch observations, **not** a complete allowlist:
the branch may have fallback behavior, and observed verbs do not establish
read versus mutation or actor policy. Those must be verified per handler
before an approved manifest entry. The line references point to the source
comparison; method and effect contracts remain `unresolved` unless separately
evidenced.

| Route | Method literal(s) and source |
| --- | --- |
| `/api/accept-fulfillment` | POST (`api/accept-fulfillment.js:9`) |
| `/api/admin-broadcast` | GET, POST (`api/admin-broadcast.js:13,21`) |
| `/api/authority-directory` | GET (`api/authority-directory.js:63`) |
| `/api/authority-invite-cancel` | POST (`api/authority-invite-cancel.js:14`) |
| `/api/authority-invite-redeem` | POST (`api/authority-invite-redeem.js:22`) |
| `/api/authority-invite` | POST (`api/authority-invite.js:29`) |
| `/api/authority-revoke` | POST (`api/authority-revoke.js:15`) |
| `/api/authorize-refund` | POST (`api/authorize-refund.js:9`) |
| `/api/backoffice` | GET (`api/backoffice.js:12`) |
| `/api/cagd-enrollment` | GET, DELETE (`api/cagd-enrollment.js:2`) |
| `/api/catalog-admin` | GET, POST, PATCH, DELETE (`api/catalog-admin.js:10,13-15,18-19`) |
| `/api/catalog-offers` | GET, DELETE, POST (`api/catalog-offers.js:12,14,25`) |
| `/api/commit-sandbox` | POST (`api/commit-sandbox.js:10`) |
| `/api/complete-refund` | POST (`api/complete-refund.js:12`) |
| `/api/db-health` | GET (`api/db-health.js:5`) |
| `/api/employee-membership-end` | POST (`api/employee-membership-end.js:8`) |
| `/api/employee-membership-sync` | POST (`api/employee-membership-sync.js:6`) |
| `/api/employee-session-lock` | POST (`api/employee-session-lock.js:13`) |
| `/api/employee-session` | POST (`api/employee-session.js:11`) |
| `/api/enrollment-verify-complete` | POST (`api/enrollment-verify-complete.js:16`) |
| `/api/enrollment-verify-start` | POST (`api/enrollment-verify-start.js:24`) |
| `/api/fulfillment-plan-schedule` | POST (`api/fulfillment-plan-schedule.js:6`) |
| `/api/fulfillment-ready` | POST (`api/fulfillment-ready.js:16`) |
| `/api/fulfillment-release-code` | POST (`api/fulfillment-release-code.js:8`) |
| `/api/fulfillment-release-redeem` | POST (`api/fulfillment-release-redeem.js:7`) |
| `/api/household-activate` | POST (`api/household-activate.js:7`) |
| `/api/household-invite` | POST (`api/household-invite.js:8`) |
| `/api/item-credit-eligibility` | GET (`api/item-credit-eligibility.js:2`) |
| `/api/item-credit-receivables` | GET (`api/item-credit-receivables.js:3`) |
| `/api/item-credit-repayment` | POST (`api/item-credit-repayment.js:3`) |
| `/api/member-auth-challenge` | POST (`api/member-auth-challenge.js:9`) |
| `/api/member-auth-verify` | POST (`api/member-auth-verify.js:7`) |
| `/api/member-notifications` | GET (`api/member-notifications.js:6`) |
| `/api/member-number-recovery-start` | POST (`api/member-number-recovery-start.js:4`) |
| `/api/member-number-recovery-verify` | POST (`api/member-number-recovery-verify.js:2`) |
| `/api/member-offers` | GET (`api/member-offers.js:2`) |
| `/api/member-orders` | GET (`api/member-orders.js:14`) |
| `/api/member-session-end` | POST (`api/member-session-end.js:7`) |
| `/api/membership-application-decide` | POST (`api/membership-application-decide.js:12`) |
| `/api/membership-apply` | POST (`api/membership-apply.js:13`) |
| `/api/membership-fee-settings` | GET (`api/membership-fee-settings.js:17`) |
| `/api/membership-renewal-cron` | GET (`api/membership-renewal-cron.js:21`) |
| `/api/membership-renewal-invoice` | POST (`api/membership-renewal-invoice.js:6`) |
| `/api/membership-status` | GET (`api/membership-status.js:6`) |
| `/api/membership-subscription-pay-sandbox` | POST (`api/membership-subscription-pay-sandbox.js:16`) |
| `/api/membership-subscription-settle` | POST (`api/membership-subscription-settle.js:9`) |
| `/api/offer-intent-purge` | GET (`api/offer-intent-purge.js:9`) |
| `/api/offer-intent-summary` | GET (`api/offer-intent-summary.js:7`) |
| `/api/offer-intent-verify` | POST (`api/offer-intent-verify.js:12`) |
| `/api/offer-intent` | POST (`api/offer-intent.js:13`) |
| `/api/offer-view` | POST (`api/offer-view.js:8`) |
| `/api/operator-orders` | GET (`api/operator-orders.js:15`) |
| `/api/owner-bootstrap` | POST (`api/owner-bootstrap.js:22`) |
| `/api/pay-sandbox` | POST (`api/pay-sandbox.js:42`) |
| `/api/paystack-rehearsal` | POST (`api/paystack-rehearsal.js:57`) |
| `/api/preview-session` | GET (`api/preview-session.js:5`) |
| `/api/process-payment-deadlines` | POST (`api/process-payment-deadlines.js:68`) |
| `/api/product-request-survey` | POST (`api/product-request-survey.js:21`) |
| `/api/promotion-compliance` | GET, PATCH (`api/promotion-compliance.js:10-11`) |
| `/api/promotions` | GET, POST (`api/promotions.js:14,16`) |
| `/api/qualified-demand` | GET (`api/qualified-demand.js:5`) |
| `/api/support-case-transition` | POST (`api/support-case-transition.js:12`) |
| `/api/support-case` | POST (`api/support-case.js:13`) |
| `/api/system-service-settings` | GET (`api/system-service-settings.js:3`) |
| `/api/workforce-domains` | GET (`api/workforce-domains.js:6`) |
| `/api/workforce-tasks` | GET, POST (`api/workforce-tasks.js:6-7`) |
| `/api/workforce-teams` | GET, POST (`api/workforce-teams.js:3-4`) |

This snapshot excludes nested files and other extensions because the current
Node discovery does; future completeness checks must detect newly introduced
entry-point mechanisms rather than silently treating that exclusion as policy.
The inventory is reproducible at this baseline with
`find api -maxdepth 1 -type f -name '*.js' -printf '%f\n' | sort`; compare
against the route names above. This command verifies only the Node filename
snapshot, not the mounted or separate worker routers.

### Other entry points and dispatch

* `config/routes.json:3-75` defines these exact rewrites; the source path
  rewrites without a method test, then downstream dispatch enforces the
  effective method:

  | External path | Effective path |
  | --- | --- |
  | `/app`, `/signin`, `/employee`, `/catalog-admin`, `/backoffice`, `/operator-fulfillment`, `/settings`, `/workforce`, `/broadcast`, `/promotions`, `/join`, `/activate`, `/household` | Corresponding `.html` file, except `/join` -> `/join.html` |
  | `/apply` | `/join.html` |
  | `/api/build-info` | `/api/db-health?probe=build-info` |
  | `/api/auth-readiness` | `/api/db-health?probe=identity-readiness` |
  | `/api/auth-client-config` | `/api/db-health?probe=auth-client-config` |
  | `/api/identity-subject` | `/api/db-health?probe=identity-subject` |

  The page rewrites ultimately serve static files and therefore only complete
  for GET/HEAD (`server/app.mjs:79-86`); aliases to `/api/db-health` inherit
  that handler's method, authentication and effect behavior. Direct
  `/api/db-health` is also an entry point and is not equivalent to the
  individual probes without their query. The four compatibility redirects
  are `/signup` -> `/join`, `/register` -> `/join`, `/index.html` -> `/`, and
  `/app.html` -> `/app` (`config/routes.json:77-97`). They produce 308 by
  default for GET/HEAD only (`lib/route-compat.js:11-29`); excluded paths and
  query handling are also in that source. These are separate records from the
  rewrite targets and direct routes.
* `server/site-gate.mjs` handles `/_site-gate` and exempts the two scheduler
  paths from the preview password gate; exemption is not scheduler
  authorization. In production the site gate returns immediately and is not
  an access control. Non-API static files are served for GET/HEAD from
  `public/`. These surfaces must be accounted for even if their eventual
  registry model differs from API capabilities.
* `worker-app/mount.mjs:12-20` claims exactly these 51 paths and three
  patterns when enabled. They precede Node API/static dispatch
  (`server/app.mjs:61-76`):

  | Claimed exact paths | Method/dispatch evidence |
  | --- | --- |
  | `/account`, `/account/logins`, `/announcements`, `/events`, `/events.ics`, `/forgot`, `/login`, `/prices`, `/privacy`, `/reset`, `/unsubscribe`, `/verify`, `/confirm-email`, `/admin/announcements`, `/admin/audit`, `/admin/events`, `/admin/items`, `/admin/items.csv`, `/admin/members`, `/admin/sessions` | Delegated to worker GET branch; its wrapper maps HEAD to GET except `/verify` and `/confirm-email`, which have a special no-body HEAD response (`worker-app/worker.mjs:238-250`). `/unsubscribe` additionally has a POST mutation branch (`:323-329`). |
  | `/api/account/delete`, `/api/account/email`, `/api/account/notify`, `/api/account/password`, `/api/account/update`, `/api/announcements/delete`, `/api/announcements/save`, `/api/events/delete`, `/api/events/save`, `/api/forgot`, `/api/items/delete`, `/api/items/image`, `/api/items/import`, `/api/items/save`, `/api/items/vote`, `/api/login`, `/api/logout`, `/api/members/disable`, `/api/members/role`, `/api/resend-verification`, `/api/reset`, `/api/sessions/revoke` | Delegated to worker POST API branch; requires matching `Origin` before branch effects (`worker-app/worker.mjs:330-335`). Route-specific authentication, method/effect and mutation checks live in subsequent branches, not in the mount declaration. `/api/logout` also attempts canonical member-session revocation before legacy logout (`worker-app/mount.mjs:44-53`). |
  | `/api/me` | Delegated worker GET read (`worker-app/worker.mjs:320`). |
  | `/api/club-session`, `/api/club-session-check`, `/api/club-session-end` | Handled directly by bridge functions (`worker-app/mount.mjs:41-43`); each requires POST (`worker-app/bridge.mjs:52,141,154`). |
  | `/api/club-employee-session`, `/api/club-employee-logout` | Handled directly by employee access (`worker-app/mount.mjs:54-55`); POST required (`worker-app/employee-access.mjs:61,101`). |
  | `/api/signup` | Intercepted in this mount and returns 410 for any method (`worker-app/mount.mjs:56`); it is not delegated to the worker POST signup handler. |
  | `/admin/crosswalk`, `/api/crosswalk/confirm` | Direct crosswalk handler; GET required for `/admin/crosswalk`, POST required for `/api/crosswalk/confirm` (`worker-app/mount.mjs:58`, `worker-app/crosswalk-review.mjs:103,112`). |

  The three patterns are `/events/<digits>.ics`, `/img/<digits>`, and
  `/admin/members/<digits>/logins`. They follow the same delegated GET/HEAD
  behavior; image and login-history reads have membership/employee policy in
  the worker (`worker-app/worker.mjs:288-319`). `/admin/crosswalk` is a direct
  crosswalk GET route (`worker-app/crosswalk-review.mjs:103`).
  `worker-app/worker.mjs:249` redirects host `www.workersfoodclub.com` to the
  apex with 301 before its method branches; worker page GET routes otherwise
  have response redirects and method-specific effects. The wrapper's unknown
  methods do not become authorized writes; trace each method to its actual
  handler response. When the mount is disabled these paths fall through to
  Node routing; when enabled an `/api/` request still encounters the
  `APP_ENV` check first (`server/app.mjs:57-62`). In particular `/api/signup`
  is 410 only in the mount, while the standalone worker's POST signup creates
  accounts (`worker-app/worker.mjs:559`). Mount initialization can run
  migrations (`worker-app/mount.mjs:24-34`); use isolated synthetic
  fixtures, never a live database.
* `config/jobs.json` declares `/api/membership-renewal-cron` and
  `/api/offer-intent-purge`; `ops/jobs/` contains prepared scheduler configs and
  runner commands. The declarations explicitly do not schedule the jobs.
  Both runners issue authenticated GET requests and do not follow redirects
  (`scripts/run-renewal-cron.mjs:4-14`,
  `scripts/run-offer-intent-purge.mjs:4-14`); handlers also require GET,
  production application access and cron authority
  (`api/membership-renewal-cron.js:20-34`,
  `api/offer-intent-purge.js:8-15`). These are mutating capabilities
  (membership invoices/standing transitions and offer-intent cleanup), not
  read-only merely because their HTTP verb is GET. The declared scheduler
  owner is `railway-cron`, but the prepared service is not active
  (`ops/jobs/README.md:1-3`). Model scheduler, runner, target, authentication,
  effects and activation separately; accountable owner and consumer remain
  unresolved pending accepted policy.
* `workers/survey/src/worker.js` has its own fetch router, including public
  configuration/submission/opt-out and administrative routes; it is not
  discovered by the Node API scan. Its deployment relationship and ownership
  need reconciliation with the survey workstream. Likewise, review the
  standalone club worker entry separately from the Node mount; do not assume
  the two have identical externally exposed paths. The survey worker exposes
  `/api/config` (its public-config method policy must be recorded),
  `/api/submit` POST, `/api/optout` POST, `/optout`, `/admin`, and
  `/api/admin/<action>` (`workers/survey/src/worker.js:983-1010,1098-1129`).
  The admin prefix authenticates `ADMIN_TOKEN`; its reads use any method
  other than POST while mutations are POST (`:983-1008`), so method/effect
  pairing must be explicit in the future manifest. The standalone club worker
  routes are dispatched by `worker-app/server.mjs:32-68` to
  `worker-app/worker.mjs`; it contains signup, login and forgot handlers.
  Standalone deployment/host ownership is unresolved here.
  The standalone Worker serves `/` itself and handles `/api/me`, the site and
  account routes, and its own `/api/*` POST actions. Mount-only bridge routes
  (`/api/club-session*`, `/api/club-employee-*`, `/api/crosswalk/confirm`)
  are not the standalone worker's handlers; verify them against each
  deployment entry independently. In the Worker wrapper, HEAD is converted
  to GET except for `/verify` and `/confirm-email`; unknown methods reach the
  405 fallback (`worker-app/worker.mjs:238-246,612-615`). This documents
  current dispatch only, not a decision to retain any standalone route.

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

The static/gate method and effect boundary is:

| Entry mechanism | Methods and observed behavior | Owner / consumer / policy |
| --- | --- | --- |
| Public-file fallback | GET/HEAD only; file read, no write. | Unresolved; public-file consumers and policy require accepted register. |
| `/_site-gate` | POST parses password and sets gate cookie; other requests continue through cookie check or deny. Applies outside production except scheduler paths; production immediately passes (`server/site-gate.mjs:38-55`). | Application owner, bypass policy and consumers unresolved here. |
| Node API discovery | Path match dispatches the handler for any method; Node router imposes no API method allowlist (`server/app.mjs:64-76`). Individual method contract/effect must be sourced from each handler; if not explicit, record unknown, not safe/read-only. | Per-handler owner, consumer and method policy unresolved pending accepted register. |

`worker-app/server.mjs:32-43` additionally answers exact request URL
`/healthz` with 200 before the optional Basic password gate; the comparison
does not check method. The standalone host adapter only enables that Basic
gate when `SITE_PASSWORD` is configured (`:30-43`). This is not the Node
`server/site-gate.mjs`, nor evidence of production application authorization.

### Precedence, aliases, and collision checks

| Request/collision | Current dispatch result and method/effect distinction | Unresolved registry fields |
| --- | --- | --- |
| `/api/<name>` where the enabled extension claims the path | After rewrite, API environment validation and site gate, extension claims before Node filesystem dispatch (`server/app.mjs:50-76`). Extension can therefore take precedence over a same-path handler if one is later added. | Explicit precedence, owner, consumer and policy. |
| `/api/signup` with extension on/off | With extension enabled and valid `APP_ENV`, mount returns 410 for all methods; with extension off, no shallow `api/signup.js` exists and Node returns 404. Standalone club worker POST signup is a separate route/effect. | Whether legacy registration stays retired in each deployment; do not reconcile by inference. |
| `/api/club-session`, `/api/club-session-check`, `/api/club-session-end`, `/api/club-employee-session`, `/api/club-employee-logout`, `/api/crosswalk/confirm` | Mount-specific exact paths; the extension handles before filesystem lookup. With extension disabled, absent corresponding shallow handler, they return 404. API environment validation runs before mount and can return 503 when `APP_ENV` is invalid. | Environment activation and alternative deployment path. |
| `/api/build-info`, `/api/auth-readiness`, `/api/auth-client-config`, `/api/identity-subject` versus `/api/db-health` | The four rewrite aliases add distinct `probe` query values to the same handler; direct `/api/db-health` has no alias-added probe. Extension matching precedes the target handler, and no listed exact mount path presently overlaps these names. | Per-probe policy and whether direct target access is supported. |
| `/signup`, `/register`, `/join`, `/apply`, `/api/signup` | GET/HEAD compatibility redirect applies to `/signup` and `/register`; page rewrites map `/join` and `/apply`; `/api/signup` is a distinct API-like route with the mounted-versus-standalone difference above. | Consumer/compatibility rationale and independent policies for each surface. |
| `/events/<digits>.ics`, `/img/<digits>`, `/admin/members/<digits>/logins` | Extension regexes claim only these bounded patterns; no wildcard route is implied. Calendar paths are excluded from compatibility redirects. Pattern validation must test boundary values, malformed digits, suffixes and near misses. | Pattern owner, consumers, actor scope and methods per pattern. |
| `/`, `/index.html`, `/app`, `/app.html` | `/` stays with main app (not claimed by extension); `/index.html` redirects to `/`; `/app` rewrites to static file and `/app.html` redirects to `/app`. Redirect processing is before rewrite and only GET/HEAD. | Root/static compatibility consumer and any host-specific exposure. |
| `www.workersfoodclub.com` versus apex host | Worker responds with 301 before its GET/POST path dispatch. This behavior is present in the standalone Worker and the mounted Worker handler when the request uses that host. `worker-app/server.mjs` health check is a separate host-server route before Worker dispatch. | Approved hosts, deployment exposure and whether all methods should redirect. |

To reproduce the mounted exact-path list at this source layout, read the
literal `EXACT` initializer and patterns at `worker-app/mount.mjs:12-17`;
compare the paths against the table above. A future completeness test should
parse/export the routing declaration rather than maintain two drifting
handwritten lists. The standalone worker uses path/method branches in
`worker-app/worker.mjs:238-246,248-605`; `worker-app/server.mjs:32-68` adds
`/healthz` before forwarding to that worker. The survey worker has an
independent fetch router at `workers/survey/src/worker.js:1098-1130`.
The observed Node handler method comparisons can be regenerated with
`rg -n "req\\.method|request\\.method" api`; review the surrounding branch
before assigning an allowlist or effect. A method token found by this search
is evidence of a source comparison only, not a fully validated contract.

Across all inventories in this section, named route owners, consumers and
ratified policies are unresolved unless a source explicitly establishes an
implementation mechanism (for example `railway-cron` as the declared
scheduler owner). Such implementation labels are not accountable business
ownership, permission approval, deployed-service evidence or activation.

`lib/app-environment.js` recognizes only `preview` and `production`.
`lib/application-auth.js` has distinct preview, member-session and production
OIDC/binding paths; `lib/production-access-policy.js` additionally requires
the production access flag and matching full commit SHAs in production.
These controls apply where called; the inventory does not imply they guard
every entry point. Navigation visibility is not authorization.

## Capability registry contract and bounded implementation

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

`config/api-capabilities.json` now records the baseline dispatch surface:
67 shallow API handlers (including two declared jobs), four API rewrites,
four compatibility redirects, all 51 exact extension paths, and its three
bounded patterns. The common
manifest defaults explicitly retain unresolved scope, owner, consumer,
requirement and effect information. The registration state preserves only
the current routing to existing source-level controls; it is not an
authorization grant or independent policy approval. The retired mounted
signup route remains a 410 tombstone, and direct, aliased and mounted route
records are separate.

`lib/api-capability-registry.js` validates route/method/environment entries,
rejects duplicates and invalid patterns, requires aliases to target registered
handlers, and treats ambiguous pattern matches as not found. In
`server/app.mjs`, API and mount resolution runs after the existing APP_ENV
check and site gate but before extension/handler dispatch. Compatibility
redirects are checked against registered targets before redirecting, and
registered redirect paths reject non-GET/HEAD methods. Unknown API or claimed
extension routes return not found; method mismatches return 405; pending routes
and disallowed environments fail closed. Registered requests continue through
the same extension or handler, so existing handler authentication, actor
binding, production exact-SHA controls, site gate and scheduler checks remain
the authorization boundary. The registry does not widen access or change
production activation. New paths/methods require explicit registration; a
manifest edit alone is not evidence that the route is authorized.
The selected dispatcher must also match the registration: a redirect uses a
redirect entry, a Node handler or job uses its registered `api/*.js` source
(including an alias target), and mounted entries use the declared mount
dispatcher identity. An absent, non-claiming or differently identified
extension cannot transfer a mounted registration to Node. This identity
binds routing configuration; it is not independent source attestation.

## Compatibility and negative test matrix

All tests use isolated synthetic identities, data, environments and service
fakes; assert status **and absence of side effects**, not status alone. Exact
expected responses and supported routes require the accepted register.

| Area | Cases and intended assertions |
| --- | --- |
| Completeness/default deny | Compare discovered handler files, route config, mount exact paths/patterns, gate/static entry points, job declarations and separately deployed worker routers to records. Add an unregistered synthetic handler, mount path and trigger: validation or dispatch fails closed. Detect duplicates, overlapping patterns, aliases, and stale records. For each recorded route also assert `owner`, `consumer` and `policy` are either evidenced or explicitly `unresolved`; unknown is not a pass disposition. |
| Environments/activation | Missing, malformed and unapproved environment, including mounted `/api/` paths; disabled/pending capability; preview versus production; production flag off, missing/malformed/mismatched SHA and stale authorization. Deny without effects; separately verify approved synthetic cases. |
| Actors and freshness | Anonymous, member, employee, operator and scheduler in wrong roles/scopes; cross-member access; expired/revoked session or binding; stale employee authority; invalid scheduler credentials. Deny without leakage or fallback to a different credential type. |
| Method/effect | For each route/environment, test allowed method and mismatches, including GET/HEAD, POST and unsupported methods. The rejection oracle is the expected denial plus unchanged fake database/storage/queue/provider mutation counters and no sensitive response fields; capture attempted effects before request and assert they remain zero. Authorized reads continue while adjacent deferred writes remain denied; do not equate unsupported with read-only. |
| Compatibility | Exercise public, member, employee and scheduler journeys that the accepted register validates, including existing preview simulated journeys, member-session read restrictions and production binding. Preserve existing authentication invocation, required scope and actor binding (including stale/revoked-session denial); verify no capability-registry denial replaces or bypasses existing auth checks and assert no added production authority. |
| Dispatch boundaries | Test direct target and all aliases/probes, query collisions, extension on/off, mount pattern boundaries and overlap precedence. Check compatibility redirects GET/HEAD only and their 308 status, preserved safe queries, excluded paths and unsafe destinations; cover extension response redirects, the hostname redirect, and mounted versus standalone signup. |
| Deferred mutations | For every deferred financial/payroll capability, test each relevant actor, environment and method with synthetic fixtures; verify no database, queue or external-provider mutation on denial. Review #189/#194 interactions privately without duplicating their changes. |
| Jobs | Test job runner authentication, wrong method, disabled/unapproved execution, repeat/concurrent behavior and failure handling without triggering a real scheduler. |

Existing reference tests include `tests/node/club-mount.test.mjs`,
`tests/node/preview-member-session-auth.test.mjs`,
`tests/node/sw1-rc3-application-auth.test.mjs`,
`tests/node/sw1-production-access-v2.test.mjs` and
`tests/node/production-authorization-boundary.test.mjs`. They do not establish
manifest completeness or replace the proposed integrated matrix. Repository
commands are in `package.json`, including `test:kernel` and `conformance`.
`tests/node/api-capability-registry.test.mjs` verifies handler/method, alias,
mount, pattern and job inventory against source and exercises synthetic
direct/alias/mounted/job requests, wrong/stale actors, environment/method
mismatches, pending and unregistered routes, and side-effect absence. The
server suite also tests an unregistered on-disk handler is denied before
import. Record focused local results and the exact implementation SHA in the
PR progress; mounted database tests require an isolated configured database
and must remain skipped when none is available. Do not run live rollback
probes.

## Stage 2 gates and unresolved decisions

1. #201 is closed and #214 merged; the exact accepted main baseline is
   `bfe8a032e366fd3fef645fc5fddce7d45aab8f8d`. Its unresolved entries are
   preserved and are not represented as independent acceptance here.
2. Resolve route-level ownership, consumers, environment/method dispositions,
   pattern overlap, static/worker boundary and policy references with decision
   owners. Unknowns remain blocked, not implicitly approved.
3. Keep the failing-before-fix regression evidence and synthetic tests; extend
   coverage only with owner-approved evidence, without asserting unverified
   actor/scope mappings. The bounded registry implementation preserves current
   handler controls and does not change production activation or access.
   Coordinate financial boundaries with #189/#194.
4. Run full appropriate conformance on the exact candidate commit. Arrange
   independent review with isolated fixtures and record evidence in the
   parent register; sensitive findings go only to an approved private channel.
   Stage 1 alone does not satisfy acceptance, authorize merge or deployment,
   or close #203.


## Current-main integration — 31 December 2026

Reconciled the new #194 preview-only repayment evidence handler with the registry: POST, preview only, direct handler dispatch; current member-session and receivable ownership checks remain unchanged. Production is denied before invoking the handler. No live financial authority is added. Preserve the four additive register rows without resurrecting removed legacy credit tests. Exact-head review and green applicable CI permit bounded source merge under the owner directive; human review is not required. Hosted route and actor certification, private ownership mapping, commercial readiness and release authorization remain distinct and open.
