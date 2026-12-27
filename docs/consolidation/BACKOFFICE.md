# Backoffice foundation: reuse matrix and scope

Status: draft PR, read-only. Nothing here is certified; see "Evidence" for what was and was not run.

## Reuse matrix

| Capability | Existing implementation | Verified gap | Proposed change | Acceptance evidence |
|---|---|---|---|---|
| People (identity, membership, number) | `application_participant`, `application_membership.public_member_id` (unique, immutable); `GET /api/authority-directory` lists grants and applications for Owner/Admin only | No single view of one person across membership, employment, bindings, cases, club link | `GET /api/backoffice?view=people\|person` joining those tables; no new table | `backoffice.test.mjs` tests 4, 5, 6 |
| Roles / multi-role | Derived: membership row, `employee_employment`, live grants | Roles are not shown together | `roles` derived per request, never stored; one `participant_id` | test 5: member + employee + authority holder is one row, count unchanged; employee without membership shows `['EMPLOYEE']` |
| Things | `catalog_category/specification/listing`, `catalog-admin` API and page | Catalog admin is a write form; no read-only list/detail with links to offers | `view=things\|thing` over the same tables | test 8 |
| Relationships | FKs and link tables: membership, employment, entitlement, application, `club.identity_crosswalk`, `preview_member_offer.listing_id` | No viewer showing status, dates and who recorded each link | `relationships[]` inside person/thing responses with `provenance` | tests 6, 8 |
| Search | none cross-entity | no search | `view=search`, prefix/ILIKE on ids, member number, SKU, name; classes the caller cannot see are absent, not zero | test 2, 3 |
| Audit | `application_access_audit`, `catalog_audit_event`, `club.audit_log`, grant rows | four stores, no joint timeline | `view=audit`, merged read of those stores, filtered by permission | test 9 |
| Permissions | `requireApplicationAuth` (live grants, live employee session, production gate, preview token), `operator:*` scopes, `tierOf` | none | called once per capability; no new scope, no bypass | tests 1, 2, 3, 7, 12 |
| Exports | none | none required for this milestone | not built; any export must reuse these scoped queries | n/a (deferred) |
| Dashboards / counts | none | none required | not built; counts would be scoped like lists | n/a (deferred) |
| Account administration | employees screen, authority invite/revoke, crosswalk review (`/admin/crosswalk`), catalog admin | editing exists in those workflows | no edit controls here; page links to them | test 13 (page is GET-only) |
| Suppliers | no table exists | n/a | not invented | n/a |

New artifacts and why reuse was not enough: `api/backoffice.js` and `lib/backoffice.js` (a cross-entity read model does not exist; each existing endpoint is single-purpose and write-oriented), `public/backoffice.html/js` (no read-only admin shell). No new table, scope, service or migration.

## Scope delivered

Entry point `/backoffice` (rewrite in `vercel.json`, credential attachment via `public/auth.js`). Sections: Search, People, Things, Audit timeline, person and thing detail. States: loading, empty, denied (403 text), unauthenticated (401 text), error, offline.

Permissions (server side): `operator:support.manage` unlocks people, memberships, crosswalk links, access audit. `operator:catalog.manage` unlocks things and catalog audit. Grant and role detail needs support plus a live tier above OPERATOR (Owner/Admin). Preview environment: the preview admin actor stands in. Identity-binding subjects, emails, crosswalk reasons and password data are never selected.

Not built, by decision: relationship editing (defined workflows already exist), exports, dashboards, counts, supplier views.

## Evidence (local only)

- `tests/node/backoffice.test.mjs`: 13 tests, real server and migrated scratch database, synthetic data. Pass.
- `tests/e2e/backoffice-browser.mjs`: Chromium against the same server; 8 checks pass (no credential, catalog-only, support-only, escaping, empty-query message, server-error state).
- Existing club tests and `fulfillment-release-wiring` still pass (63 tests in the combined run); `typecheck`, `canon:check`, `traceability:check`, `journeys:check`, `production-authorization:check` pass.
- Limits: production-mode live-grant resolution is exercised for the authority rule only (test 7) with a fake principal; the full production OIDC path for `/api/backoffice` was not run. Nothing hosted or production was exercised.
