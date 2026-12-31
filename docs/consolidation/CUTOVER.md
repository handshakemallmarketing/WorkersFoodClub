# Production cutover checklist and rollback (prepared, **not authorized**)

> **Mandatory superseding gate (2026-12-30):** Execute none of the historical steps below until E1–E9 in the [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) are accepted on the exact integrated candidate and the owner separately approves the live release. The historical window plan is a rehearsal outline, not an executable authorization. Require full old-view capability parity (member and employee), canonical cart/stock/settlement, real browser + isolated PostgreSQL, independent business-plan approval, isolated restore, no duplicate jobs, and measured rollback. Before final export enumerate *all* current write paths, verify source/runtime/targets, freeze or capture every write; do not assume only one writer or a tiny dataset. Do not discard Live imports or switch DNS without proved safe containment, authorized reconciliation and a reverse-write plan preserving every post-cutover identity/order/financial/stock change. If reconciliation cannot be guaranteed, abort and keep the current Worker. No production data, DNS, release or provider action authorized.

Nothing below is done. Each numbered gate needs its own approval. Not authorized by this work: merging, production deploy or migration, DNS cutover, enabling new production authentication, real announcement emails, live Paystack/funds/CAGD/credit expansion, weakening approvals or exact-release controls, deleting/archiving/disconnecting anything, disabling the Cloudflare Worker.

## Before the window
1. **Re-check sources.** Re-fetch GitHub `main` and this branch; re-read Cloudflare's active version and script hash. If it is not version 42 / hash `f67683ae...ee96`, re-snapshot, re-run `port-worker.mjs`, re-reconcile. Do not cut over a stale port.
2. Resolve the open decisions in README (signup journey, admin grants, images, email, privacy text).
3. Give the cutover its own exact-release approval for the commit being deployed; schedulers: canonical renewal/purge jobs scheduled on Railway exactly once; Live backups moved off the 29 February schedules and a missing-backup alert confirmed.
4. Rehearse on `test`: migration dry run and apply on a real export, full journey tests, backup restore.

## Writes during migration
Put the Cloudflare Worker in read-only for the window (maintenance page for `/api/` writes) **or** accept a short freeze: members cannot sign up, vote, or change settings while the final export is taken. Planned length: minutes (current data is tiny). No other write path exists.

## Window
1. Freeze writes. 2. Final D1 export (one owner, off GitHub). 3. `migrate-d1 --apply` on Live. 4. Read the report: zero drift, zero relationship problems, digests match. 5. Review crosswalk: `QUARANTINED`/`PROPOSED` rows go to a named reviewer; nobody is auto-linked. 6. Former admins receive club administration only if governance gives them canonical grants (`authority:owner`, or `operator:catalog.manage` + `operator:broadcast.manage`) and they sign in with a member session plus an employee session; nothing in the club schema grants it. 7. Deploy the approved commit with `CLUB_SITE_ENABLED=true`. 8. Smoke on the Railway domain. 9. DNS: change `workersfoodclub.com` and `www` from the Worker route to Railway (Cloudflare stays DNS and traffic protection; keep TTL short beforehand). 10. Watch logs, login history, backups.

## Sessions and identity conflicts
All club sessions and pending links are invalid after cutover (by design): members sign in again with the same password; unverified accounts request a new verification mail. Identity conflicts never merge; they sit `QUARANTINED` until reviewed.

## Rollback
Until step 9: nothing public changed; discard the Live import (club schema only) and redeploy the previous commit. After step 9: point DNS back to the Worker route (still deployed and untouched). Data created on Railway after the cutover would need exporting back; therefore keep the freeze/read-only rule for the first hours and do not retire the Worker until a separately approved verification. The Worker's D1 database is not modified by any step here.

## Post-cutover reconciliation
Counts and digests again against the final export; spot-check one member sign-in; confirm next daily backup ran and the watcher is green; confirm no duplicate scheduler or double email; record SHAs (GitHub, Cloudflare version) in the release record.

## Addendum: integrated public experience (this branch)
Added gates for the one-site cutover. All remain unapproved.
* **Routing.** Before DNS moves, confirm on the candidate host: `/` is the integrated home, `/app` the offers application, `/signin` the chooser, legacy URLs redirect (`/signup`, `/register`, `/index.html`, `/app.html`), and `/unsubscribe`, `/verify`, `/confirm-email`, `/reset`, `/events.ics` answer without redirect (club-browser.mjs covers these).
* **Public home content.** The homepage states no opening date, no price and no collection point because none is confirmed. Owner to supply them or approve the current wording.
* **Members-only events and announcements.** Owner decision recorded in ROUTE_MAP.md.
* **Privacy wording.** Each deployment describes its own processing (Railway test and production deployments say Railway). The Cloudflare domain and email claims appear only once `PRIVACY_STATE=cutover` is set in the same approved change as the domain move, after the review listed in `PRIVACY_WORDING.md`; verify `/privacy` on the live domain.
* **Single ownership of jobs.** Renewal and purge crons run on Railway only (one scheduler owner per job, defined in `config/jobs.json`); the Vercel crons no longer exist.
* **Write reconciliation.** Between the D1 snapshot and cutover, signups on the Worker are lost unless the Worker is frozen; see "Writes during migration" above. The Worker's signup is already retired on the Railway side (410), so a frozen Worker plus the final export is the minimum.
* **Rollback.** DNS back to the Worker route (kept untouched). Data written on Railway after cutover is not copied back; decide before the window whether that is acceptable.
