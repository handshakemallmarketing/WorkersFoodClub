# Feature reconciliation register (Cloudflare Worker v42 -> this repository)

"Port" = reproduced by `worker-app/tools/port-worker.mjs` from the frozen snapshot; the unchanged request handling is the Worker's own code. Evidence is a test in `worker-app/test/` (HTTP against real PostgreSQL) unless noted. The earlier port is listed as the starting point.

| # | Feature (v42) | In earlier port | Destination | Decision | Evidence |
|---|---|---|---|---|---|
| 1 | Signup, Turnstile, rate limits, verification mail, resend | yes | **retired as a public journey**: `POST /api/signup` answers 410 to `/join`; account login, verification-mail resend and the Turnstile/rate-limit code stay for migrated accounts | `/join` is the one enrollment. Club entry is by member session (`/api/club-session`); migrated accounts keep password sign-in with `email_verified` as an explicit state, grants club pages only | `club-bridge.test.mjs`, `tests/e2e/club-browser.mjs`, `app.test.mjs` |
| 2 | Login, lockout 10/15 min, logout, forgot/reset | yes | same | keep; PBKDF2-SHA256 hashes carried unchanged | `app.test.mjs`, `migration.test.mjs` |
| 3 | Price list, votes, item admin, photos, CSV export/import | yes | same | keep; photos stay on R2 via S3 API (decision open) | `app.test.mjs` |
| 4 | Roles page `/admin/members`, `/api/members/role` | yes | same, but only inside the club site | keep for club pages; **not** employee/operator authority | `app.test.mjs` |
| 5 | Account delete (last admin protected), privacy page | yes | same | keep; privacy text rewritten for Railway, review needed | `app.test.mjs` |
| 6 | Profile update (`/api/account/update`) | no | same | port | `features.test.mjs` (profile update) |
| 7 | Password change + notice mail + other-device sign-out | no | same | port | `features.test.mjs` #9 |
| 8 | Verified email change (`pending_email`, `/confirm-email`) | no | same | port | `features.test.mjs` #9 |
| 9 | Announcements: feed, admin, publish/draft, pin, XSS-safe | no | same | port | `features.test.mjs` #3 |
| 10 | Announcement email once (`emailed_at`), preferences, one-click unsubscribe (GET confirm, POST act, List-Unsubscribe) | no | same | port; real sending stays off (`MAIL_MODE=log` in tests and test env) | `features.test.mjs` #4 |
| 11 | Events: member list upcoming/past, admin, validation | no | same | port | `features.test.mjs` #5 |
| 12 | `.ics` single and combined | no | same | port | `features.test.mjs` #5 |
| 13 | Member and admin login history, 90-day retention | no | same | port | `features.test.mjs` #6 |
| 14 | Admin sessions page, revoke one / all, current protected | no | same (`sessions.id` replaces D1 `rowid`) | port | `features.test.mjs` #7 |
| 15 | Disable / enable account, signs out everywhere | no | same | port | `features.test.mjs` #8 |
| 16 | Audit log, admin-only, 365-day prune | no | same | port | `features.test.mjs` #10 |
| 17 | Security headers (CSP, frame, nosniff, referrer, permissions), HEAD handling | no | same | port | `features.test.mjs` #2 |
| 18 | Permission checks (admin-only 404/403, Origin check on `/api/` POST) | partly | same | port | `features.test.mjs`, `app.test.mjs`, `club-mount.test.mjs` |
| 19 | D1 tables absent from earlier port: announcements, events, login_events, audit_log; users columns `pending_email`, `disabled`, `notify_announcements`, `unsub_key` | no | `worker-app/schema.sql` (idempotent) | add | schema applies twice; tests |
| 20 | Cloudflare `is_admin` boolean as authority | yes | n/a | **not authority anywhere**: imported as 0, column constrained to 0, role route retired (409); club administration is derived per request from verified canonical authority (`is_canonical_admin`) | `migration.test.mjs` (authority matrix), `club-bridge.test.mjs` |
| 21 | Member numbers | n/a (never existed in Worker; only `users.id`) | main application | unchanged; no club code touches them | crosswalk test |
| 22 | Edge-only behaviour (HSTS at Cloudflare edge, Turnstile, DNS) | n/a | Cloudflare stays in front | retain | CUTOVER.md |

Known gaps against the register: logged-in photo upload and CSV import/export under the new shim are exercised only by `app.test.mjs` as far as the earlier port covered them; email delivery and List-Unsubscribe acceptance by real providers are unverified (simulated only).
