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
| Authoritative identity | After opening, the page asks `POST /api/club-session-check` what the browser's cookie is: `bound` (this member session's), `other` (a different member session that is still live), `dead` (a club session whose member session ended) or `absent`. It reports `ok` only on `bound`. The answer carries no id and sets no cookie. | `openClub`, `clubSessionCheck` |
| One identity per profile | A browser profile has one club cookie and therefore one active member identity. The page never takes the cookie back. When the window gains focus (read-only, at most once a second) or another tab announces a change (a `BroadcastChannel` message that carries no identity), the page asks the server again. Anything other than `bound` is an identity change: this tab stops acting as its account, ends its own member session (named by its own Bearer, so the other account's session and cookie are untouched), drops its in-memory credential and says why. A tab whose cookie belongs to a live other account shows that account's server-backed state ("My account"); a tab whose session was ended elsewhere shows signed out. | `reconcile`, `identityChanged`, `announce` |
| Switching | Switching is an explicit sign-in (Member Number and phone code, after "Verify to place orders" when the browser already has an account). The latest explicit sign-in owns the cookie; the other tabs stop on the announcement or on focus. A sign-in whose cookie is overtaken before it is proven (`check` is not `bound`) is a conflict and stops that tab too: there is no second attempt to win the cookie back. | `verify`, `openClub` |

## Stated limits
- One browser profile, one active member identity: two tabs signed in as different members cannot coexist. The most recent explicit sign-in wins; the other tab stops and must sign in again. Nothing reclaims the cookie automatically, including window focus.
- The server cannot know which browser a request came from, so it cannot refuse a late `Set-Cookie`; it makes the result harmless (a club session of an ended member session is refused) and the page stops rather than guessing. A stale cookie for an ended member session therefore signs the tab out with an explanation instead of silently re-opening the club session.
- Employee sessions (`emp_session`, `employee_session`) are a different cookie and table and are not touched by any of this.

## Regression evidence
- `tests/node/club-session-race.test.mjs` (5): cleanup for A sent with B's cookie ends A only; A's own cookie is cleared; an orphan cookie is cleared; a bridge that loses a race to revocation opens nothing; the binding check and its four states (`bound`, `other`, `dead`, `absent`).
- `tests/e2e/member-session-browser.mjs`, section 11 (real browser, responses held at the network): 11a account A to B with A's response released afterwards and a late A cookie put in the jar (the window stops, the cookie is not taken back, B's member session is ended, an explicit sign-in switches; /api/me, /account, the displayed state and reload are asserted); 11b/11c repeated switching with a stale failure and a stale success released out of order; 11d sign-out during bridging; 11e delayed failed bridge then automatic and manual retry. Section 12, two tabs of one profile: 12a with a held bridge response in the earlier tab, 12b a plain later sign-in. Each asserts the cookie-backed identity in both tabs, that focus does not take the cookie, that the stopped tab's account requests are refused, the canonical member session states and the displayed state after reload.
- Against the earlier implementation (`26fb324a`, which re-opened the club session on focus) section 11a fails: the window never stops and never explains, it takes the cookie back.
- Hosted: not covered by earlier runs. See `HOSTED_EVIDENCE.md`, request 7 package.
