# Member-session authentication in preview

Why this exists: hosted request 5 (`623d7967`) failed because a member who signed in through the real page was signed out within a second. The page called `/api/member-orders` and `/api/member-notifications` with the member-session token; preview authentication did not know that credential and answered 401; the page read every 401 as "session ended". The local harness never set `PREVIEW_API_AUTH_SECRET`, so it never took the preview path and did not show it.

## Rule (server, `lib/application-auth.js`)

| Environment | Bearer `wfc_...` (member session) | Any other bearer |
|---|---|---|
| `APP_ENV=production` | unchanged: member scopes use the member-session validator, everything else goes to OIDC and the canonical binding | unchanged |
| `APP_ENV=preview` | validated by the **same** validator, **only** for `PREVIEW_MEMBER_SESSION_SCOPES` = `member:orders.read`, `member:notifications.read`. Any other scope: 401 `MEMBER_SESSION_NOT_ACCEPTED` | the preview verifier, unchanged |
| unset or any other value | not accepted (403 `PREVIEW_AUTH_PREVIEW_ONLY`, no lookup) | unchanged |

- The credential type is chosen by what the client sent, never by which check failed. A failed member session is answered as a member-session failure (`MEMBER_SESSION_INVALID`, `MEMBER_SESSION_EXPIRED`, `MEMBERSHIP_NOT_ACTIVE`, `MEMBER_SESSION_LOOKUP_FAILED`); it does not fall through to the preview verifier, and a preview token never reaches the member validator.
- Expiry, revocation and membership restriction are enforced by the validator that production uses (state `ACTIVE`, `expires_at`, active membership with standing `ACTIVE` or `GRACE`).
- Employee, operator and workforce authority is not touched: those scopes still need their own credential (preview token, or in production OIDC plus the canonical binding and the live employee session). A member session satisfies none of them, and the sandbox write scopes (`member:purchase.commit`, `member:payment.execute`, `member:fulfillment.accept`, `member:engagement.survey`) are not designated either. In preview those calls with a member token now answer 401 `MEMBER_SESSION_NOT_ACCEPTED`; the page does not treat that as an ended session.
- The principal is the member's own participant. Handlers scope data by `principal.actorId`, so a member reads only their own orders and notifications.

## Client (`public/member-auth.js`)

A 401 from a protected endpoint ends the session only when (a) the response names the session (`MEMBER_SESSION_INVALID`, `MEMBER_SESSION_EXPIRED`), or (b) for any other 401 body, the authoritative `/api/membership-status` answers 401 with one of those codes. Otherwise the session stays open and the refused request still fails for its caller. A 403 (restricted membership, no scope) never ends a session. `POST /api/club-session` is classified the same way (401 with a session code means expired; any other 401 is "unavailable", retryable). Fail-closed behaviour is kept: nothing the server refused is shown as success.

## Evidence (local, synthetic, external delivery off)

- `tests/node/preview-member-session-auth.test.mjs`: `PREVIEW_API_AUTH_SECRET` configured; real handlers on a scratch database. Valid session reads orders and notifications; expired, revoked, restricted and forged sessions get the session or membership reason; a member session is refused on employee, operator and sandbox scopes; an employee preview token does not satisfy member scopes; outside preview nothing is looked up; production mode locally (`APP_ENV=production`, mail in log mode) routes member sessions to the validator, refuses the preview token and never consults the validator for an operator scope.
- `tests/e2e/member-session-browser.mjs` (also the hosted journey): real browser sign-in, then orders and notifications answer 200 and nothing ends the session, an endpoint-level 401 neither ends the session nor lets the request through (the status check is made first), no employee authority for a member, navigation, reload, logout, revocation and expiry seen through the member endpoints, restricted membership refused with 403 and still signed in, failed bridge and retry.
- Both fail on the previous code (verified).

## Limits

Preview only. This is not production identity: no production OIDC provider, no production configuration, no hosted production-mode run. Production behaviour is exercised locally only.

## Enterprise workspace recovery contract (2026-12-30)

Maintain one canonical membership/session owner; legacy club/account bridge is compatibility only and employee session is distinct. #220 addresses client selected-offer retention, authorized order navigation, canonical pickup-code bearer, generation/sequence guards on order/notification projections and removal of private state on logout/switch. Exact-head engineering conformance passed but Chromium fixture failed at initial CTA wait; independently prove real account A→logout/switch→B, late requests and revocation, wrong actor, pickup-code and no restoration of A data at both browser and server boundaries. Never expose prior-member state or weaken server guards just to make checkout work. The sandbox HTTP checkout remains separate synthetic preview; #208 carries canonical lineage through simulated checkout without bypass. [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) E3/E5 govern acceptance, not old hosted evidence alone.
