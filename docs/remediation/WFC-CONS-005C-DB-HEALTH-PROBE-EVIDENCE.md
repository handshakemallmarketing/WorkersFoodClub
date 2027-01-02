# WFC-CONS-005C db-health probe evidence — #203-R2 (WFC-MA-001)

Bounded increment under issue #203, coordinated on #200. Assignment:
#203 comment 8297613600, released on #200 comment 8297616598, following
the accepted read-only investigation in #203 comment 8297397448. Base main
`7cb3712246211a9206b558e0392752b877e50c93`. This increment adds tests and
this evidence only: no runtime, registry, policy, schema, financial,
prospect, landing, or register changes, and no production activation. It
does not close #203.

## Method and limits

`tests/node/api-db-health-probes-203.test.mjs` invokes the **real**
`api/db-health.js` handler through the **real** capability registry
(`config/api-capabilities.json`) and dispatcher (`server/app.mjs` with the
real `config/routes.json` rewrites), over a loopback HTTP server in an
isolated synthetic environment:

- `DATABASE_URL` is removed for every scenario, so no database is ever
  contacted and the `isolation-evidence` advisory-lock effect is never
  attempted; preview-only probes are verified up to the
  missing-configuration boundary only.
- All deployment identifiers are fabricated (`synthetic-*`,
  `synthetic.invalid`, a repeated-`a` SHA). No live request, credential,
  or operational detail is used or published.
- The handler reads `process.env` directly; each scenario sets and
  restores the exact keys it touches.

These tests **characterize current behavior; they do not ratify it as
policy.** Where current behavior is unrestricted, the tests pin it so a
future policy decision changes expectations deliberately, not silently.

## Evidence matrix (tested)

| Case | Surface | Observed current behavior |
| --- | --- | --- |
| Alias ≡ direct | `GET /api/build-info` vs `GET /api/db-health?probe=build-info` (production + preview) | 200, identical body; key set `branch, commitSha, deploymentId, deploymentUrl, environment, ok`; `Cache-Control: no-store` |
| Alias ≡ direct | `/api/auth-readiness`, `/api/auth-client-config`, direct `probe=identity-readiness`, direct `probe=auth-client-config` | 200, all four bodies identical; readiness key set (10 keys, see test); `memberAuthStoreConfigured=false`, `memberAuthRuntimeReady=false`, `liveFundsAuthorized=false` with no DB configured |
| Alias collision | `/api/build-info?probe=identity-subject` / `isolation-evidence` / unknown; `/api/auth-client-config?probe=build-info` | Registered alias destination wins; pinned probe response returned, caller value ignored |
| Production access flag | Readiness with exact-SHA authorization enabled, then mismatched SHA | `applicationAccessEnabled`/`productionApplicationAccessEnabled` true only on exact match; runtime-ready stays false without auth store |
| Consumer-shape gap | Readiness body vs legacy fields | `configured`, `provider`, `clientId` are absent from the current readiness shape (recorded, not fixed) |
| Retired probes | `/api/identity-subject`, direct `probe=identity-subject`, direct `probe=config-isolation` | 410 with retired error codes; `/api/config-isolation` has no alias (404) |
| Preview-only probes in production | Direct `probe=isolation-evidence` (incl. valid-format nonce), `probe=database-target-fingerprint` | 403 preview-only denial before any DB access; no registered aliases (404) |
| Absent/unknown probe | No probe, empty, unknown, `BUILD-INFO`, `build_info` | Not allowlisted: falls through to default health; with no `DATABASE_URL`, 503 `{ok:false,status:"unavailable",error:"DATABASE_URL_MISSING"}` |
| Duplicate probe params | `?probe=build-info&probe=identity-subject` and reverse | First value wins |
| Methods | `POST/PUT/PATCH/DELETE/HEAD/OPTIONS` on direct + all aliases | 405 at registry, `Allow: GET`; handler's own 405 guard also verified directly |
| Path variants | Trailing slash, case variant, `.json` suffix | 404, no dispatch |
| Preview site gate | Preview alias/direct without cookie, wrong cookie, no password configured | 401 (gate page) / 401 / 503 closed, before handler |
| Preview gated-in | Build-info, readiness, preview-only probes, retired, unknown with valid synthetic cookie | Environment `preview`; readiness access enabled but store unconfigured; preview-only probes pass env check then 503 `DATABASE_URL_MISSING`; retired 410; unknown falls through to 503 |
| Invalid environment | `APP_ENV=staging` on alias + direct | 503 `APP_ENV_INVALID` before handler |

## Explicit negative assertions for existing isolation controls

- Preview-only probes are denied in production (403), including with a
  syntactically valid nonce, and cannot be reached through any alias or
  alias collision.
- Preview as a whole is site-gated: no/wrong cookie and
  no-password-configured all fail before the handler.
- Alias probe collisions cannot substitute a retired, preview-only, or
  unknown probe identity.
- Non-GET methods fail closed at the registry for every alias and the
  direct path; path variants do not dispatch.
- Readiness never reports a configured/ready auth store or authorized
  live funds in these fixtures, and production access enablement requires
  the exact-SHA match.

## Findings / discrepancies (open, not remediated here)

1. **Direct probe access is unrestricted by actor.** In production, any
   unauthenticated caller can invoke every non-preview-only probe directly
   via `/api/db-health?probe=<value>`, bypassing alias identity. The
   handler performs no actor check for any probe. Whether direct probes
   are a supported interface, and per-probe actor policy, remain
   unresolved — this slice pins the behavior without blessing it.
2. **Probe values are not allowlisted.** Absent/empty/unknown/case-variant
   values fall through to the default DB-health response rather than a
   denial. With a database configured that response includes database and
   schema names; that configured-DB shape is **not** exercised here (no DB
   in fixture) and remains untested by this increment.
3. **Consumer-shape gap persists.** Legacy `auth-client-config` consumers
   reading `configured`/`provider`/`clientId` receive none of those
   fields from the current handler. Whether those consumers are dead or
   broken is unresolved; no runtime change is made here.
4. **Registry metadata remains unresolved.** Scope/owner/consumer/effects
   for the handler and each alias are still recorded as Unresolved, and a
   single handler entry cannot express per-probe policy (including the
   transient advisory-lock effect of `isolation-evidence` with a nonce,
   which this fixture deliberately never triggers).

## Tested vs untested

Tested: direct/alias equivalence and collisions, absent/unknown/duplicate
probe handling, retired probes, preview-vs-production simulation including
the site gate, method handling at registry and handler, response key sets,
exact-SHA production-access reflection, invalid-environment denial.

Untested (by design or boundary): any behavior requiring a configured
database (default health success/degraded shapes, `isolation-evidence`
success and nonce lock semantics, fingerprint success), hosted/preview
deployment behavior, real consumer pages against the readiness shape, and
integrated acceptance. No claim of certification is made.

## Unresolved policy and minimal next remediation proposal

Unresolved for the coordinator: (1) supported-entry decision — aliases
only vs direct probes; (2) per-probe actor policy for unauthenticated
production access; (3) accountable owner/consumer for the direct-only
preview probes; (4) registry per-probe metadata; (5) `auth-client-config`
consumer contract.

Minimal next step, if the coordinator decides direct probes are
unsupported or actor-restricted: a bounded query-allowlist/actor check at
dispatch or handler level for `/api/db-health`, with this increment's
characterization expectations flipped to denial for the restricted cases
and alias behavior preserved. That is a separate allocation; nothing here
pre-decides it, assigns owners, or changes activation policy.

## Exclusions honored

Claude's #223 E2 reserved paths, PR #240/#243, payment/financial,
prospect/consent, landing, and register surfaces were not touched. No
live data, deployment, sends, permissions, DNS, or infrastructure change.
No self-merge; #203 remains open.
