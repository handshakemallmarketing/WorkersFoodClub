# Consolidation: Cloudflare Worker into the main application (one repository, one Railway app)

Status: **review branch, not merged, nothing in production changed.** Source inventory: [SOURCE_INVENTORY.md](SOURCE_INVENTORY.md). Feature register: [FEATURE_REGISTER.md](FEATURE_REGISTER.md). Migration: [MIGRATION.md](MIGRATION.md). Railway: [RAILWAY_READINESS.md](RAILWAY_READINESS.md). Cutover and rollback: [CUTOVER.md](CUTOVER.md).

## What this branch does

1. Brings the deployed Cloudflare Worker (version 42) into this repository as a frozen, hash-checked snapshot with provenance: `worker-app/source/cloudflare/`.
2. Re-ports that exact snapshot to Node + PostgreSQL with a reproducible script (`worker-app/tools/port-worker.mjs`; CI fails if `worker.mjs` drifts from it). The earlier `worker-app/worker.mjs` was a port of an older, mixed snapshot and lacked announcements, events, calendar export, sessions, disable, login history, the audit log and the account self-service routes. All of them are now present and tested.
3. Lets the main server mount the club site on the same origin (`CLUB_SITE_ENABLED=true`, default off). One process, one Railway service, one origin. Main-app routes are untouched; the one collision is `/` (see "Open decisions").
4. Adds forward-only migration tooling from a D1 export to PostgreSQL, with reconciliation and an identity crosswalk that **proposes** links to canonical memberships and never writes to canonical tables.

## Identity model (what is and is not unified)

| Concept | Authority | Club site's role |
|---|---|---|
| Membership, Member Number, standing, rights | Main application (`application_membership`, `public_member_id`, 12-digit, immutable) | None. Club code never reads or writes it. |
| Contact verification before membership | Main application (BLV2-DEC-031) | Club accounts are "site logins". A club session before email verification stays an explicit account state (`users.email_verified=0`) and grants nothing beyond the club pages. |
| Employee / operator authority | Main application governed grants (`application_authority_grant`, operator scopes) | Cloudflare `is_admin` is **not** imported (`is_admin=0` on load). Former admins wait in `legacy_admin_review` for a deliberate grant. |
| Link between a club account and a membership | `club.identity_crosswalk` | Exact verified-email match to exactly one non-ended membership becomes `PROPOSED`; shared or unverified contacts are `QUARANTINED`; everything else `NO_MATCH`. Only a named human reviewer can set `CONFIRMED` (database constraint). Names never match. |

Consequence: possessing a club account, or being linked, grants no membership, no number and no purchasing authority. Settlement cannot issue a replacement number because the club schema has no number to issue.

## Open decisions (these block cutover; none is guessed here)

1. **One signup journey.** The club signup (`/api/signup`, logs the person in immediately) and the main app's verify-before-provision enrollment (`/join`) are still two journeys. This branch keeps both, side by side, and keeps `/` on the main page. A product decision is needed on which one the public form on `/` uses and what the club signup becomes (for example: collect the contact, verify, then hand over to `/join`). `CLUB_HOME=club` hands `/` to the club home page, which reproduces today's live home page.
2. **Admin grants.** How former club admins are granted employee/operator authority (which scopes) is a governance decision under the executive-approval rules.
3. **Images.** Recommended: keep R2 and use its S3-compatible endpoint (`S3_ENDPOINT`, `S3_BUCKET`), because keys `items/<id>` and `image_v` stay valid and no copy is needed. Alternative: copy to the Railway bucket. Needs an owner decision and an R2 access key (not requested here).
4. **Email.** The club site sends through the Cloudflare Email API (`CF_API_TOKEN`). Whether production mail stays there or moves to the main app's delivery path is open.
5. **Privacy text** now names Railway; it needs owner/legal review before real use.

## Not done, and why

- **No Railway deployment of this branch.** The test web service tracks the default branch and sits behind the test-site password, which I did not read. Repointing it and setting `CLUB_SITE_ENABLED`, `PUBLIC_ORIGIN`, `MAIL_MODE=log`, Turnstile test keys is a one-line list in RAILWAY_READINESS.md, ready for approval.
- **Vercel-specific authorization workflows** (`VERCEL_GIT_COMMIT_SHA` in `production-application-access-activation.yml` and `production-access-v2-recovery.yml`, the Vercel wait step in `conformance.yml`) are **not** rewritten here: they are exact-release controls and changing them needs the executive-approval path. Inventory and proposed change in RAILWAY_READINESS.md.
- **No production data was read.** The D1 database holds 1 account, 15 sample items and 1 vote; the rehearsal uses synthetic data only.
- Browser-driven (Playwright) runs against the mounted app: not done in this branch; HTTP-level end-to-end tests against real PostgreSQL are.
