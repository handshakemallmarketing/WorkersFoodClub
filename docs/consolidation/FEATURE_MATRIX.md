# Feature preservation matrix (feature -> route -> service -> test evidence)

"Source copied" is not evidence. Each row names the automated check that exercises the behaviour. Evidence level: **L** local run, **CI** exact-head GitHub run. Hosted and production evidence are separate and not claimed here.
Test files: `W` = `worker-app/test/{app,features}.test.mjs`; `B` = `tests/node/club-bridge.test.mjs`; `X` = `club-crosswalk.test.mjs`; `E` = `club-employee*.test.mjs`; `M` = `club-mount.test.mjs`; `I` = `integrated-experience.test.mjs`; `UI` = `tests/e2e/club-browser.mjs` (browser); `PX` = `tests/e2e/public-experience-browser.mjs`.

| Worker feature | Route / service | Test evidence | Notes |
|---|---|---|---|
| Public pages, health | `/`, `/prices`, `/privacy`, `/api/health` | W "public pages and health"; I homepage, links | `/` is now the main application's integrated home |
| Security headers, HEAD | Worker | W "security headers and HEAD handling" | |
| Origin check on API writes | Worker | W "API rejects a missing or foreign Origin" | |
| Abuse protection (rate limits, forged client IP) | Worker | W "signup limiter", "a client-supplied cf-connecting-ip cannot dodge the limiter", "login: ... rate limit", "account lockout after 10 failures" | |
| Password gate for test copies | `server/site-gate.mjs` | W "password gate for test copies"; UI gate checks | |
| Club signup | retired | W/B "club signup is retired; /join stays the one enrollment journey"; I `/api/signup` 410 | by design |
| Email verification link | `/verify` | W "verify email link works once"; I `/verify` never redirected | |
| Login, wrong password, rate limit | `/login` | W "login: wrong password, right password, rate limit" | |
| Forgot / reset password; old sessions end | `/forgot`, `/reset` | W "forgot + reset password; old sessions end" | |
| Password change signs out other devices; email change needs confirmation; notify toggle | `/account` | W "account self-service ..." | |
| Profile update | `/account` | W "profile update saves name, party size and notes; empty name refused" | |
| Logout, resend verification throttle, account delete | `/account` | W "resend verification is throttled; logout; account delete" | |
| Login history (member and admin views) | `/account/logins` | W "login history is recorded, member and admin views, other members are refused" | |
| Session revocation (admin list, revoke one/all, not self) | `/admin/sessions` | W "admin sessions: ..." | |
| Disable / reinstate account | `/admin/members` | W "disable: blocks login ..."; E "Owner protection ..." | |
| Audit history | `/admin/audit` | W "audit log records admin actions and is admin-only" | |
| Announcements (member-only, pin order, admin writes) | `/announcements` | W "announcements: member-only ..." | |
| Announcement email, preferences, unsubscribe | `/unsubscribe` | W "announcement email: sent once, only to verified, enabled members; unsubscribe round trip"; I unsubscribe never redirected; UI "mail links are not redirected" | mail is simulated outside production |
| Events and ICS (single and combined) | `/events`, `/events.ics` | W "events: validation, upcoming vs past, ics single and combined"; I ICS never redirected | |
| Catalog items, prices, votes, CSV, import, roles | `/admin/items*` | W "admin: items, prices, votes, csv, import, members, roles" | |
| Images (storage-less behaviour, upload rules) | `/img/*` | W "images: not found without storage, upload rejected ..." | R2 upload not exercised: needs storage binding at cutover |
| One identity: member session opens club session | `/api/club-session` | B (rejects, active member, suspended later loses access, revocation and expiry end club session) | |
| Migrated account handover and conflicts | `/admin/crosswalk` | B "an existing club account with the same verified email is not taken over"; X (all); UI J05-J29 | human-reviewed, never auto-merged |
| Employee without membership; scope limits; dual role | `/employee`, `/admin/*`, `/backoffice` | E (all); UI employee and backoffice checks; `tests/e2e/backoffice-browser.mjs` | |
| Legacy `is_admin` inert | migration | `migrate` tests (`worker-app/test/migration.test.mjs`) | |

## Integrated-journey checks added in this branch
| Journey | Check |
|---|---|
| Homepage is the single public home; no competing signup | I test 1; PX; UI "the homepage is the single public home with the shared header" |
| Homepage -> Join -> enrollment form, header kept | PX |
| Member sign-in chooser (member, existing account, employee) | I test 4; PX; UI |
| `/app#signin` opens the member sign-in dialog | PX |
| Member session -> club session -> "My account"; revocation returns header to "Member sign in" | PX |
| Legacy URLs redirect, query kept, no loop, no open redirect, mail/ICS/API untouched | I tests 6-7; PX; UI |
| Every public link resolves; no Vercel or Railway hostnames | I tests 3, 8 |
| Desktop and 375px mobile: no horizontal overflow, nav reachable | PX; UI (also found and fixed a real overflow on `/app` and `/join`) |
| Honest unavailable states (club pages missing, review required) | `member-bridge.js` messages; B for the 409 cases |

## Not covered, stated plainly
* R2 image upload and Resend delivery run only with real bindings (hosted, separate approval).
* Browser-level proof that the member page calls `/api/club-session` after a real sign-in is not automated: PX makes the call from Node (the test server is not served from the configured public origin). The wiring is checked statically (`integrated-experience.test.mjs`, last test: listener, token path, page load) and the endpoint itself by B.
* The production OIDC path for employees has never run (preview-token auth only).

## Enterprise parity overlay (2026-12-30)

The historical matrix above is the Worker preservation layer, not the complete enterprise acceptance matrix. Use the [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) source map and E2–E6 scenarios to evidence all retained member accounts, catalog publishing, inventory custody/allocation, basket/quantity, orders, simulated settlement, pickup/acceptance, exceptions and repeat purchase. Existing package or route is not proof that an authenticated UI journey works. Maintain canonical/compatibility/writer disposition and owner-approved exception for each retired old-view function. #220 currently has 29 reported focused local passes and exact-head engineering CI PASS, but [fixture Chromium FAIL 0/4](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52878365566) before substantive journeys; parity remains unverified. #207, #208 and #210 must demonstrate one authority and real server+database/browser evidence before retirement.
