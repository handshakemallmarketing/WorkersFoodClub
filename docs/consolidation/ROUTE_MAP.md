# Route ownership map (one site at workersfoodclub.com)

Status: historical integrated-experience baseline, amended by the owner-directed P0 enterprise-first entry correction (31 December 2026). Source candidate only; no hosted or live certification claimed.
Every page carries one header (`public/site-nav.js`, or the same markup on pages built from `public/site.css`): How it works, FAQ, Price list, Offers, Join, Employee, Member sign in (shows "My account" while a club session exists).

## Public (no sign-in)
| Route | Owner | Notes |
|---|---|---|
| `/` | `config/routes.json`, `config/api-capabilities.json` | GET/HEAD 307 to `/app` after site gate; query preserved, no-store. One canonical workspace, not a marketing front door. The Worker never owns `/`. |
| `/about` | `public/index.html` | Secondary information, FAQ and business positioning from #218; no competing signup form. Legacy `/#how`, `/#faq`, `/#status` anchors—including links retained by the unchanged Worker port for standalone compatibility—are carried to this page by the existing workspace in the integrated host. |
| `/join`, `/apply` | `public/join.html`, `api/enrollment-verify-*`, `api/membership-apply` | The one enrollment journey (verify phone, Member Number, annual invoice, settlement activates). |
| `/signin` | `public/signin.html` | Chooser: Member (`/app#signin`), existing club account (`/login`), Employee (`/employee`). |
| `/prices` | Worker | Price list. |
| `/privacy` | Worker | Privacy policy. |
| `/app` | `public/app.html` | Primary enterprise workspace and canonical destination. Guests browse permitted sample offers; authenticated sections retain their existing authority and sandbox restrictions. Full cart/inventory/settlement parity remains open. |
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
| `/index.html` | 308 to `/about` |
| `/app.html` | 308 to `/app` |
| `POST /api/signup` | 410 with `redirect: "/join"` (unchanged) |
| API, mail, calendar, callback paths | never redirected (`lib/route-compat.js`, tested) |

Rules: exact path match, GET/HEAD only, same-origin destination only, no loops, rules live in `config/routes.json` `redirects` and are read by the Railway server (the Vercel platform reads the same list while Vercel still serves).

## Decisions made and where they can be changed
1. **Events and announcements stay members-only.** The brief lists them as public information; the Worker gates them behind login and they can list member-only content. Making them public is a privacy decision, not a routing one. A public "Where we are" section on `/about` covers the public need until decided.
2. **`/` enters the canonical enterprise workspace.** `/about` communicates the business purpose and does not imply that order placement alone creates member value. The redirect alone conveys no authority.
3. Payments remain sandbox-only; the homepage says so.

## Enterprise navigation and authority overlay (2026-12-30)

The [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) is the current target; the earlier route listing is source history, not proof of active production. The primary `/app` workspace expresses the member purchasing-power mission; marketing is secondary at `/about`. Keep canonical /app (Overview, Browse Offers, My Orders, Notifications), /activate, /household and linked /account available only as authorized; /employee and scoped operational pages remain distinct. No second signup or member authentication, no duplicate catalog writer, no alternate checkout/settlement authority. #216 must register methods, roles, runtime environment, approved activation and compatibility routes, default-deny unknown handlers; menu visibility is not access control. #220 restores workspace navigation and client session isolation but the corrected exact-head fixture passed 4/4 (synthetic only); combined/hosted evidence remains pending. Verify old direct links, mobile/desktop, stale/revoked sessions, guest/member/employee denials, mounted behavior and API/mail/ICS links before cutover. Vercel is retired; older platform wording above is historical.
