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

Entry point `/backoffice` (rewrite in `config/routes.json`, credential attachment via `public/auth.js`). Sections: Search, People, Things, Audit timeline, person and thing detail. States: loading, empty, denied (403 text), unauthenticated (401 text), error, offline.

Permissions (server side): `operator:support.manage` unlocks people, memberships, crosswalk links, access audit. `operator:catalog.manage` unlocks things and catalog audit. Grant and role detail needs support plus a live tier above OPERATOR (Owner/Admin). Preview environment: the preview admin actor stands in. Identity-binding subjects, emails, crosswalk reasons and password data are never selected.

Not built, by decision: relationship editing (defined workflows already exist), exports, dashboards, counts, supplier views.

## Review findings (2026-12-27): classification and evidence

"Confirmed" means a regression test fails on the module as it stood at `a03c78b` and passes now (`tests/node/backoffice-authority.test.mjs`, run against both versions). "By inspection" means confirmed from the query text; the regression test exists but the old module could not be run through the same fixture.

| # | Concern | Result | Evidence |
|---|---|---|---|
| 1 | `resolveAuthority` ignored `target_prefix`, so a target-scoped Admin or Owner marker gave the global roster | **Confirmed, fixed** | Old module returned `true` for a scoped Admin grant. Now requires `target_prefix IS NULL`. |
| 2 | `tierOf(...) !== 'OPERATOR'` treated any other value as authorized | **Not exploitable today, fixed anyway** | `tierOf` returns only `OWNER`, `ADMIN`, `OPERATOR` (read from `hierarchy.js`). Now only the two elevated answers authorize; any other value, `undefined` or `null` denies (tested). |
| 3 | Person view labelled a future-dated grant ACTIVE | **Confirmed, fixed** | Old: `x-future` reported `ACTIVE`; now `SCHEDULED`. |
| 4 | `AUTHORITY_HOLDER` ignored `valid_from`, and a revocation dated in the future was treated as already revoked | **Confirmed, fixed** | Canonical rule is `revoked_at IS NULL OR revoked_at>now()`; old module showed no authority role for a grant still effective for another hour. Labels now `ACTIVE_REVOCATION_SCHEDULED`, `REVOKED`, `EXPIRED`, `SCHEDULED`, `ACTIVE`; target-scoped grants carry `scope` and the separate role `TARGET_SCOPED_AUTHORITY`. |
| 5 | Search joined every membership, listing a person once per membership | **Confirmed, fixed** | Schema allows several memberships (only ACTIVE is unique per participant). Old search returned 2 rows for one person; now one row per participant, the matching or ACTIVE membership shown. |
| 6 | `MEMBER` role shown for an ended membership | **Confirmed, fixed** | Old module labelled an ENDED membership `MEMBER`. Now `roles` holds current facts; `formerRoles` holds `FORMER_MEMBER` / `FORMER_EMPLOYEE`. Counted in SQL, so page limits cannot change a role. |
| 7 | Bounded relationship queries implied completeness | **Confirmed, fixed** | Sections hold up to 20 rows; the response now carries `relationshipsComplete` and `truncated` (names of cut sections); search and lists report `peopleTruncated`, `thingsTruncated`, `nextAfter`; the page shows a notice. |
| 8 | Person audit omitted membership-linked events and migrated-account events | **Confirmed by inspection, fixed** | The filter was `participant_id=subject OR membership_id=subject` (a participant id), so events recorded only against a membership id were missed, and crosswalk events were skipped whenever a subject was given. Now covers the person's membership ids and `crosswalk.*` events linked through them. |
| 9 | A recently revoked old grant could vanish behind the audit limit | **Confirmed, fixed** | Old query ordered by `created_at` and appended revocations afterwards. Issue and revocation events are now separate streams, each ordered by its own time. |
| 10 | Ties in timestamps gave unstable order | **Confirmed, fixed** | Sorted on time only. Every source now orders by time then id; the merged sort adds source and id. |
| 11 | A malformed audit timestamp breaks the whole timeline | **Confirmed, fixed** | Old module threw `RangeError: Invalid time value` on a `club.audit_log.at` value that is not a date. Now `at: null`, sorted last, event kept. |
| 12 | Unauthorized classes, counts or relationship detail leak through search, pagination or errors | **Ruled out** | Tests: catalog-only callers get no `people` key and no person ids; support-only callers get no things; no authority events or grant detail without authority; refusal bodies carry only an error code; unknown and forbidden records differ only by status. |
| 13 | Immutable member numbers could change | **Ruled out** | Read-only handler (405 on non-GET); snapshot test shows memberships byte-identical after every view; restore rehearsal shows numbers unchanged. |
| 14 | Revoked parent grants should revoke delegated children | **Ruled out by policy** | `api/authority-revoke.js` states `parent_grant_id` is provenance only and does not cascade; the read model mirrors that (tested) and shows "delegated from" so a reviewer can see the chain. |

Unresolved: production-path behaviour with a real identity provider (see limits).

## Evidence

- `tests/node/backoffice.test.mjs`: 13 tests (verified by count). `tests/node/backoffice-authority.test.mjs`: 12 tests. Real server and migrated scratch database, synthetic data. 25 pass.
- `tests/e2e/backoffice-browser.mjs`: Chromium against the same server, **10** checks pass (the earlier 8 plus truncation notice and permission withdrawn mid-session).
- `tests/e2e/club-browser.mjs` includes 9 backoffice checks that run only when hosted/local tokens are supplied; `scripts/certify-hosted.mjs` mints them.
- Related local rehearsals: `backup-restore-verify.test.mjs` (4), `cron-concurrent-execution.test.mjs` (2), `certify-snapshot.test.mjs` (2).
- Evidence levels: the API tests use preview tokens (permission shape) and, for authority, a bound canonical principal through the same SQL rule used in production with the OIDC verifier stubbed; none uses a real identity provider. Hosted evidence for the earlier head is in HOSTED_EVIDENCE.md.
- Limits: a fake principal or preview token does not certify production OIDC. The `/api/backoffice` production path through a real provider has not been run. Only `e90b4c44` was hosted-verified.

## Stale responses (review finding, fixed)

Every backoffice read is guarded by authentication and view generations, aborted when superseded and inert once stale; sign-out and identity change clear protected state first. Details, the regression suite and the failing-before/passing-after output: `BACKOFFICE_STALE_RESPONSES.md`.

## Next focused increment (not part of #185)

Goal: let a support or catalog operator carry out concrete management tasks from the page, reusing existing workflows, with the read-only foundation as the entry point. Each task keeps its own approval, validation and audit; there is no generic "edit anything" form and no super-admin bypass.

| Task | Reuse | New UI only where needed | Validation, audit, acceptance |
|---|---|---|---|
| Review and confirm a proposed migrated-account link | `/admin/crosswalk`, `POST /api/crosswalk/confirm` (one transaction, idempotent, writes `club.audit_log`) | Link from the person's `CLUB_ACCOUNT_LINK` row to the review page | Same permission (`operator:support.manage`); confirm never changes a member number; the audit row appears in the person timeline. |
| Grant, invite and revoke employee authority | `authority-invite`, `authority-revoke`, `authority-directory` (tier rules in `hierarchy.js`) | Link from the person's grant rows | Owner/Admin only; self-grant refused; last Owner cannot be revoked; events visible in the authority audit. |
| Maintain a listing (name, SKU, active) and its offers | `catalog-admin` mutations (`catalog_mutate_*`) | Link from thing detail | `operator:catalog.manage`; catalog audit event per change; offer price changes follow existing validation. |
| Record a support note or close a case | `support_case` workflow and `operator:support.manage` | Case list on the person page | Case state transitions as defined; audit timeline shows them. |
| Employee sponsorship of a membership | `employee_membership_entitlement` workflow | Entitlement row action | Existing eligibility rules; no second membership created. |

Not in the increment: free-form relationship editing (there is no table for it), supplier records (no table), exports and counts (must reuse the scoped queries), bulk operations. Acceptance for every task: an API test with deny cases per scope, a browser check for the denied and success states, a hosted run through the existing certifier, and no change to member numbers.

## Enterprise operations recovery boundary (2026-12-30)

Preserve scoped staff access and protections independent of membership. Read-only backoffice is not a replacement for existing catalog publishing, inventory/receiving, allocation, fulfillment and exception/remedy operations. Reuse existing /catalog-admin, /operator-fulfillment and canonical domain primitives; verify authorize/deny, separation of duties, canonical publisher/writer, stock/settlement reconciliation and member privacy in #207/#208 with E4–E6 in [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md). Do not duplicate staff login, backoffice, inventory or catalog writers. Earlier draft/hosted notes are historical, not evidence of integrated enterprise parity.
