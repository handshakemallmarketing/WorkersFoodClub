# Session transitions: switching accounts, signing out and bridging

Review finding (PR 186, P2): an older `POST /api/club-session` response can arrive after the person has switched accounts. The browser applies its `Set-Cookie` whether or not the page still wants the result, so the page's generation check does not protect the cookie jar, and the old cleanup (`POST /api/club-session-end` with whatever cookie the browser held) could end the newer account's session while the page kept showing `club = 'ok'`.

## What cannot be relied on
- A generation counter: it decides what the script does with a response, not what the browser does with its headers.
- `AbortController`: aborting proves nothing about a request the server already processed or a cookie the browser already applied.
- Order of arrival.

## What the design does instead
| Layer | Rule | Where |
|---|---|---|
| Client: no overlap | Every request that can set or clear the club cookie (open, end, drop, reconcile) runs through one queue, one at a time. A superseded request is aborted, and the cleanup it needs is queued behind it. | `public/member-auth.js` (`exclusive`, `abortBridge`) |
| Client: targeted cleanup | A switch ends the previous account with `Bearer <previous token>`, so cleanup names the member session it is for. Cleanup never relies on the cookie. | `endClubFor` |
| Server: a bearer is the scope | With a bearer, `club-session-end` ends only that member session and the club sessions it opened. The cookie's club session is removed only if it belongs to that member session (or to none). The cookie is cleared only when it was removed or names no live session; another account's cookie is never cleared. | `worker-app/bridge.mjs` (`endMemberSessions`) |
| Server: no late sessions | The bridge re-reads the member session inside its transaction with a share lock. A revocation that is in flight waits for the commit and then deletes what was inserted; one that already committed is seen. A revoked member session never gets a live club session. | `clubSession` |
| Server: a late cookie is inert | A club session of a revoked member session is refused and removed on its next use. A stale `Set-Cookie` for an ended account therefore signs nobody in. | `enforceMembership` (unchanged) |
| Authoritative identity | After opening, the page asks `POST /api/club-session-check` whether the cookie the browser holds belongs to this member session. It reports `ok` only on `bound: true`; a mismatch is repaired once by opening again, then reported as unavailable. The answer carries no id and sets no cookie. | `openClub`, `clubSessionCheck` |
| Reconciliation | When the window gains focus or becomes visible (at most every 2 seconds) the page re-asks. A cookie that is not this member session's is repaired, so a late Set-Cookie cannot leave the page claiming account pages it does not have. | `reconcile` |

## Stated limits
- One browser profile has one club cookie. Two tabs signed in as different members take turns: the tab that is brought into view takes the cookie back (each repair opens one new club session, which expires with its member session). Nothing here makes two accounts coexist in one profile.
- The server cannot know which browser a request came from, so it cannot refuse a late `Set-Cookie`; it makes the result harmless and the page reconciles.
- Employee sessions (`emp_session`, `employee_session`) are a different cookie and table and are not touched by any of this.

## Regression evidence
- `tests/node/club-session-race.test.mjs` (5): cleanup for A sent with B's cookie ends A only; A's own cookie is cleared; an orphan cookie is cleared; a bridge that loses a race to revocation opens nothing; the binding check.
- `tests/e2e/member-session-browser.mjs` section 11, real browser, delayed responses held at the network: 11a account A to B with the stale response released afterwards (plus a late A cookie put in the jar and reconciled), 11b stale failure, 11c repeated switching with responses released out of order, 11d sign-out while bridging, 11e delayed failed bridge then retry. Each asserts the cookie-backed identity (`/api/me`), `/account` in a second tab, the displayed state, reload, and the canonical member session state. Against the previous implementation 11a fails (`the cookie signs someone in`: B's cookie is gone).
- Hosted: not covered by earlier runs (they were at an earlier SHA). See `HOSTED_EVIDENCE.md`, request 7 package.
