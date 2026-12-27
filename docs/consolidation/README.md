# Consolidation: Cloudflare Worker into the main application (one repository, one Railway app)

Status: **review branch, not merged, nothing in production changed.** Source inventory: [SOURCE_INVENTORY.md](SOURCE_INVENTORY.md). Feature register: [FEATURE_REGISTER.md](FEATURE_REGISTER.md). Migration: [MIGRATION.md](MIGRATION.md). Railway: [RAILWAY_READINESS.md](RAILWAY_READINESS.md). Cutover and rollback: [CUTOVER.md](CUTOVER.md).

## What this branch does

1. Brings the deployed Cloudflare Worker (version 42) into this repository as a frozen, hash-checked snapshot with provenance: `worker-app/source/cloudflare/`.
2. Re-ports that exact snapshot to Node + PostgreSQL with a reproducible script (`worker-app/tools/port-worker.mjs`; CI fails if `worker.mjs` drifts from it). The earlier `worker-app/worker.mjs` was a port of an older, mixed snapshot and lacked announcements, events, calendar export, sessions, disable, login history, the audit log and the account self-service routes. All of them are now present and tested.
3. Lets the main server mount the club site on the same origin (`CLUB_SITE_ENABLED=true`, default off). One process, one Railway service, one origin. Main-app routes are untouched; `/` always stays with the main app.
4. Adds forward-only migration tooling from a D1 export to PostgreSQL, with reconciliation and an identity crosswalk that **proposes** links to canonical memberships and never writes to canonical tables.

## Identity model (what is and is not unified)

| Concept | Authority | Club site's role |
|---|---|---|
| Membership, Member Number, standing, rights | Main application (`application_membership`, `public_member_id`, 12-digit, immutable) | None. Club code never reads or writes it. |
| Contact verification before membership | Main application (BLV2-DEC-031) | Club accounts are "site logins". A club session before email verification stays an explicit account state (`users.email_verified=0`) and grants nothing beyond the club pages. |
| Employee / operator authority | Main application governed grants (`application_authority_grant`, operator scopes) | Cloudflare `is_admin` is **not** imported (`is_admin=0` on load). Former admins wait in `legacy_admin_review` for a deliberate grant. |
| Link between a club account and a membership | `club.identity_crosswalk` | Exact verified-email match to exactly one non-ended membership becomes `PROPOSED`; shared or unverified contacts are `QUARANTINED`; everything else `NO_MATCH`. Only a named human reviewer can set `CONFIRMED` (database constraint). Names never match. |

Consequence: possessing a club account, or being linked, grants no membership, no number and no purchasing authority. Settlement cannot issue a replacement number because the club schema has no number to issue.

## Decisions made (by the owner's mandate) and how they are implemented

1. **One signup journey: `/join`.** The club `POST /api/signup` answers `410` with `{"redirect":"/join"}`; `/` always stays with the main app (`CLUB_HOME` is gone). Club profile fields (party size, notes) are not collected at signup any more; they stay editable on the club account page after entry.
2. **One account-to-membership link.** `POST /api/club-session` (worker-app/bridge.mjs) accepts only a canonical member session token (`member_session`, membership ACTIVE, standing ACTIVE or GRACE). It finds or creates the club account **by membership id** through `club.identity_crosswalk` (state CONFIRMED, `reviewed_by = system:member-session`), never by name or an unverified contact. A bridged account has no usable password. Each club session records the member session that opened it (`club.sessions.member_session_id`); on every club request that member session must still be ACTIVE, unrevoked and unexpired, and the membership ACTIVE with standing ACTIVE/GRACE, otherwise the club session is deleted before the request is served (a dead membership removes every club session of the account). The sign-in page (`public/member-auth.js`) opens the club session right after the member signs in. Possessing an account or number grants nothing; member numbers are never written by the club schema.
3. **Ambiguity is quarantined.** If a club account with the same email already exists (migrated Cloudflare account), the bridge answers `409 CLUB_ACCOUNT_REVIEW_REQUIRED` and creates nothing; the existing crosswalk review decides. An unverified application email is never used.
4. **Club administration is employee authority, on its own path, independent of membership.** Two entries exist and nothing transfers between them:
   - *Member path:* `POST /api/club-session` (above), the `session` cookie, membership rules, member-session enforcement. It never confers administration.
   - *Employee path:* `POST /api/club-employee-session` (`worker-app/employee-access.mjs`) authenticates with the **existing** canonical employee credentials and sets a separate `emp_session` cookie. In production-class environments that is the OIDC identity plus the signed `x-employee-session` token, resolved by the existing `resolveApplicationPrincipal` (ACTIVE identity binding, one live global grant containing the exact scope or `authority:owner`, the `employee_session` row for that participant unrevoked and unexpired); in the isolated test environment it is the existing HMAC preview API token. The cookie is bound to the employee session actually presented (`club.employee_access`, at most the 20-minute canonical lifetime), and **every** request re-runs the canonical check for the exact scope of the route, failing closed. No membership, crosswalk or member session is needed or created, and an employee session that merely exists for the same person in the database is never used implicitly.
   - A person with both uses two cookies. Suspending or ending a membership restricts only the member path; revoking an employee session or grant removes only administration. Target-scoped grants (`target_prefix` set) do not authorize club administration.
   - The stored `users.is_admin` flag stays inert (CHECK allows only 0, importer forces 0) and `/api/members/role` answers 409. There is no grant tool; approval text is not an input to any decision. Route-to-scope mapping: FEATURE_REGISTER.md. Audit rows record `employee:<participant id>` as the actor.
5. **Images:** R2 retained initially (S3-compatible endpoint, keys unchanged). **Email:** the Cloudflare Email API stays behind the host's mail adapter; `MAIL_MODE=log` is the simulated delivery used in tests and on Railway test.
6. **Privacy text** names Railway; **owner/legal review is still required before real use** (does not block isolated testing).

## Still open

- **Which former club admins should receive canonical grants**, and under which scopes: a governance decision made through the existing authority process. No grants were made, and no real employee authority was created for this work.
- **Production employee entry** needs the existing employee-session issuance (`/api/employee-session`, step-up) wired to the club entry page; this branch ships the server side and the preview path only. The production path is covered by tests with a stand-in OIDC verifier, not by a live identity provider.
- **Migrated Cloudflare accounts**: how an existing account holder moves to a member session (the supported path is: complete `/join`, then the review of the proposed crosswalk row by a person). Until then migrated accounts keep their password sign-in and have no membership link.

## Not done, and why

- **Deployed to Railway `test` only** (see RAILWAY_READINESS.md for the prior configuration and rollback). Production (`Live`) is untouched. The test site password is unreadable through the Railway connector (values are redacted), so the browser journeys were run against the same commit locally; running them against the deployed URL needs the password.
- **Vercel-specific authorization workflows** (`VERCEL_GIT_COMMIT_SHA` in `production-application-access-activation.yml` and `production-access-v2-recovery.yml`, the Vercel wait step in `conformance.yml`) are **not** rewritten here: they are exact-release controls and changing them needs the executive-approval path. Inventory and proposed change in RAILWAY_READINESS.md.
- **No production data was read.** The D1 database holds 1 account, 15 sample items and 1 vote; the rehearsal uses synthetic data only.
- Browser journeys (`tests/e2e/club-browser.mjs`, Chromium, 16 checks) pass against the mounted app on a throwaway PostgreSQL. The same script has a remote mode for the isolated Railway URL (see RAILWAY_READINESS.md); it has not been run there because the gate password cannot be read from here.
