# WFC-CONS-005C residual evidence — #203-R1 (WFC-MA-001)

Bounded increment under issue #203, coordinated on #200. Base main
`f499ed1a95d554934bf37c7ecbba47ba8b9e377c` (#216 registry merged; 68 direct
handlers, default deny). This increment adds tests and this evidence only:
no runtime, registry, auth-handler, schema, financial, prospect, landing,
or register changes, and no production activation. It does not close #203;
route-by-route actor/scope/ownership mapping and integrated acceptance
remain residual work.

## What was already covered (not duplicated)

`tests/node/api-capability-registry.test.mjs` (#216) already verifies
manifest completeness against handler files, aliases, mounts, patterns and
jobs; synthetic direct/alias/mounted/job dispatch with wrong/stale actors;
method/environment/pending denial; dispatch-kind binding (mount vs handler
vs redirect vs alias); ambiguous patterns; retired tombstones; and the
preview-only #194 repayment handler. Handler-level authority for
`/api/authority-directory` is covered by
`tests/node/sw1-authority-directory.test.mjs`.

## New coverage in this increment

`tests/node/api-authority-residual-203.test.mjs` exercises the real
registry through `server/app.mjs` with isolated synthetic handlers standing
in for non-financial routes (no production handler, database, or
credential is touched; denial assertions include absence of read/write
effects, not status alone):

| Case | Route / surface | Expected |
| --- | --- | --- |
| Positive control | `GET`/`POST /api/workforce-teams` (employee) | 200; one read, one write |
| Wrong actor | `GET`/`POST /api/workforce-teams` (anonymous) | 403; no read/write effect |
| Path variants | case, trailing slash, `%2d`-encoded hyphen, `.json` suffix, extra segment | 404 before handler invocation, even for employee |
| Normalization | `//api/...` and `/api/../api/...` | Lands on canonical path; employee check still applies (403 anonymous, 200 employee) — no authority gained |
| Method denial | `HEAD`/`OPTIONS`/`PUT`/`PATCH`/`DELETE` on GET/POST route | 405 with `Allow: GET, POST`; handler never runs |
| Alias probe collision | `/api/build-info?probe=identity-readiness` | Registered alias destination wins; handler sees `probe=build-info` |
| Alias variants | `POST`, trailing slash, case variant of `/api/build-info` | 405/404; target handler not invoked |
| Mounted patterns | `/img/{id}`, `/admin/members/{id}/logins` GET/HEAD | 200; admin pattern keeps employee check (403 anonymous) |
| Pattern writes | `POST`/`PUT`/`DELETE` on read patterns | 405; mount effect count unchanged |
| Pattern near-misses | suffix, trailing slash, encoded digits, negative, alphanumeric, singular `login` | 404; mount effect count unchanged |
| Environment | missing, `staging`, uppercase `PRODUCTION` `APP_ENV` | 503 before handler import/call |

## Findings

No defect was confirmed in the cases above; the tests start green against
existing behavior and act as regression evidence. Two observations are
recorded as gaps for the residual mapping, not asserted as policy:

1. Direct `GET /api/db-health?probe=<value>` is a registered handler path,
   so a caller can supply a probe value without using an alias. Whether
   direct probe access is supported, and per-probe actor policy, remain
   unresolved in `docs/remediation/WFC-CONS-005C-PLAN.md`; this increment
   does not change or ratify that behavior.
2. Registry entries still record owner/consumer/scope/requirement as
   unresolved (explicitly, per #216). Nothing here invents ownership or
   scope mappings; #240's ownership proposal and the residual
   route-by-route mapping remain the vehicle for that.

## Exclusions honored

Payment, payroll, credit/deferred effects (#232/#231), entry recovery
(#242), prospect consent (#241), landing/prospect surfaces, and Claude's
#222/#241 scope were not touched. No live money, data, deployment, sends,
permissions, DNS, or infrastructure change.

## Remaining residual actions for #203

- Route-by-route actor/scope/ownership/policy mapping, including the
  direct-probe question above and unresolved metadata.
- Real negative authority/activation verification against mounted/UI
  compatibility (canonical vs legacy source), jobs, and direct-link
  consumers, coordinated with #232, #210, #229, #213.
- Integrated/hosted acceptance remains separate from this source-only
  evidence.
