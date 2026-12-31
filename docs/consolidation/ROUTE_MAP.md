# Route ownership map (one site at workersfoodclub.com)

Status: implemented on branch `feat/integrated-public-experience`; **not deployed**. Local and CI evidence only.
Every page carries one header (`public/site-nav.js`, or the same markup on pages built from `public/site.css`): How it works, FAQ, Price list, Offers, Join, Employee, Member sign in (shows "My account" while a club session exists).

## Public (no sign-in)
| Route | Owner | Notes |
|---|---|---|
| `/` | `public/index.html` | The one enterprise homepage. Copy reflects the member-centered food purchasing, supply-orchestration and price-resilience mission, with online ordering as one function and canonical enrollment as a separate journey. One h1, no form. The Worker's own `HOME` is unreachable (the mount never claims `/`) and carries the retired signup form; it stays unreferenced. |
| `/join`, `/apply` | `public/join.html`, `api/enrollment-verify-*`, `api/membership-apply` | The one enrollment journey (verify phone, Member Number, annual invoice, settlement activates). |
| `/signin` | `public/signin.html` | Chooser: Member (`/app#signin`), existing club account (`/login`), Employee (`/employee`). |
| `/prices` | Worker | Price list. |
| `/privacy` | Worker | Privacy policy. |
| `/app` | `public/app.html` | Member commerce surface (formerly `/`), one function of the broader enterprise. Browsing offers needs no sign-in; ordering needs a member session. |
| `/login`, `/forgot`, `/reset` | Worker | Existing club accounts (migrated, linked to a Member Number after staff review). |
| `/unsubscribe`, `/verify`, `/confirm-email`, `/events.ics` | Worker | Links held in email and calendars. Never redirected. |

## Member (verified member session)
| Route | Owner |
|---|---|
| `/app` (orders, notifications, payments in sandbox only) | main application |
| `/account`, `/account/logins` | Worker, reached through `member-bridge.js` -> `POST /api/club-session` |
| `/announcements`, `/events` | Worker. **Members only**, as in the Worker today (see "Decisions") |
| `/activate`, `/household` | main application |

## Employee (separate entry, no membership required)
| Route | Owner |
|---|---|
| `/employee` | employee sign-in and administration entry |
| `/backoffice` | read-only backoffice (#185) |
| `/catalog-admin`, `/operator-fulfillment`, `/settings`, `/workforce`, `/broadcast`, `/promotions` | existing operator pages |
| `/admin/*` (club administration, crosswalk review) | Worker, behind the employee session and scope |

## Compatibility
| Old URL | Behaviour |
|---|---|
| `/signup`, `/register` | 308 to `/join`, query kept |
| `/index.html` | 308 to `/` |
| `/app.html` | 308 to `/app` |
| `POST /api/signup` | 410 with `redirect: "/join"` (unchanged) |
| API, mail, calendar, callback paths | never redirected (`lib/route-compat.js`, tested) |

Rules: exact path match, GET/HEAD only, same-origin destination only, no loops, rules live in `config/routes.json` `redirects` and are read by the Railway server (the Vercel platform reads the same list while Vercel still serves).

## Decisions made and where they can be changed
1. **Events and announcements stay members-only.** The brief lists them as public information; the Worker gates them behind login and they can list member-only content. Making them public is a privacy decision, not a routing one. A public "Where we are" section on `/` covers the public need until decided.
2. **`/` serves no application data.** Offers sit at `/app`; the enterprise homepage communicates the business purpose and does not imply that order placement alone creates member value.
3. Payments remain sandbox-only; the homepage says so.

## Enterprise navigation and authority overlay (2026-12-30)

The [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) is the current target; the earlier route listing is source history, not proof of active production. The public homepage expresses the member purchasing-power mission. Keep canonical /app (Overview, Browse Offers, My Orders, Notifications), /activate, /household and linked /account available only as authorized; /employee and scoped operational pages remain distinct. No second signup or member authentication, no duplicate catalog writer, no alternate checkout/settlement authority. #216 must register methods, roles, runtime environment, approved activation and compatibility routes, default-deny unknown handlers; menu visibility is not access control. #220 restores workspace navigation and client session isolation but the corrected exact-head fixture passed 4/4 (synthetic only); combined/hosted evidence remains pending. Verify old direct links, mobile/desktop, stale/revoked sessions, guest/member/employee denials, mounted behavior and API/mail/ICS links before cutover. Vercel is retired; older platform wording above is historical.
