# Backoffice hardening: requirement to test map

Each row names the test file and the test title that pins the behaviour. `pnpm run test:kernel` runs all of them against a scratch Postgres.

| Hardening item | Test (file: title) |
|---|---|
| Authority needs a live, global Owner or Admin marker; none, future, expired, scoped, ordinary are denied | `backoffice-authority.test.mjs`: "authority needs a LIVE, GLOBAL Owner or Admin marker…" |
| Every liveness check uses the one canonical predicate | `backoffice-authority.test.mjs`: "every grant-liveness test in the read model carries the canonical predicate verbatim" |
| Target-scoped grants never count as global authority; person view labels grants by real state | "person view labels grants by their real state and never counts future or scoped grants as a global authority" |
| Future, expired and revoked grants (immediate and scheduled revocation) | "revocation: immediate revocation denies at once; a revocation dated in the future stays effective until…"; "revoking a parent grant does not silently revoke a child…" |
| Fail-closed tiers (no credential, forged, expired, unrelated scope) | `backoffice.test.mjs`: "no credential, a forged, an expired or an unrelated-scope credential gets nothing"; "catalog authority sees things… and nothing about people"; "support authority sees people… and nothing about things" |
| Revoked-during-session callers lose access | `backoffice-authority.test.mjs`: "HTTP: Admin, ordinary operator and revoked-during-session callers see exactly what their live authority allows" |
| Search de-duplicates a person with several memberships; ambiguous member number handled | "a person with several memberships appears once in search and in the list; the ambiguous member number…" |
| Pagination bounded and stable; invalid input refused | `backoffice.test.mjs`: "invalid input is refused; unknown records are 404; paging is bounded and stable" |
| Truncation is stated, never implied complete | `backoffice-authority.test.mjs`: "search says when it is truncated…"; "current and former roles are labelled separately; bounded sections say they are bounded" |
| Membership-linked and target-scoped audit events | "audit: target-scoped issuance is labelled, tied timestamps order deterministically, person timeline…"; "authority audit: an old grant revoked just now is not lost behind newer issuances…" |
| Crosswalk (provenance) audit | `backoffice.test.mjs`: "relationship provenance: confirmed link names its reviewer; a proposal is shown as unreviewed…" |
| Cross-scope denial | `backoffice.test.mjs`: the catalog and support tests above; "grant and role detail is shown only with authority-level permission" |
| Employee without a membership | "one person can hold several roles without a duplicate identity; employee access needs no membership" |
| Malformed data cannot break the timeline | `backoffice-authority.test.mjs`: "a malformed audit timestamp cannot break the whole timeline" |
| Read-only, nothing changes on read | `backoffice.test.mjs`: "reading changes nothing…"; "the page is read-only, builds its DOM safely…" |
| Production gate still governs | `backoffice.test.mjs`: "the production-access gate still governs the backoffice…" |
| Browser UI and permission views | `tests/e2e/backoffice-browser.mjs` (local) and the remote run in hosted certification |
