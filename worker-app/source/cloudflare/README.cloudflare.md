# workersfoodclub.com

A single Cloudflare Worker that serves the Workers Food Club site, member signup, login, email verification and password reset.

| File | What it is |
|------|------------|
| `worker.js` | The whole application: pages, API, auth, email. Plain JavaScript, no build step. |
| `schema.sql` | D1 database schema (`users`, `sessions`, `tokens`). |
| `wrangler.jsonc` | Worker config: bindings, custom domains, logging. |

This folder is a copy of what is deployed. `worker.js` was checked against the live Worker with a SHA-256 hash and matches exactly.

## Routes

- Pages: `/`, `/login`, `/forgot`, `/reset?token=`, `/verify?token=`, `/account`
- API (POST, same-origin only): `/api/signup`, `/api/login`, `/api/logout`, `/api/forgot`, `/api/reset`, `/api/resend-verification`; GET `/api/me`
- `www.workersfoodclub.com` redirects (301) to `workersfoodclub.com`.

## How it works

- Passwords are hashed with PBKDF2-SHA256 (100,000 iterations, the Workers maximum) and a random salt.
- Sessions and one-time tokens are random 256-bit values. Only their SHA-256 hashes are stored.
- Signup logs the person in right away and emails a verification link (24 hours, single use).
- Password reset links last 1 hour and work once. Resetting signs out every other session.
- 10 wrong passwords lock an account for 15 minutes.
- Per-IP rate limits on signup, forgot-password and resend (3 a minute) and login (10 a minute). The limiter is approximate, so short bursts can get through but sustained abuse is blocked.
- Signup and forgot-password forms are protected by Cloudflare Turnstile (managed mode). The Worker verifies the token with Cloudflare before doing anything; if verification fails or errors, the request is refused.
- Email is sent with Cloudflare Email Sending from `hello@workersfoodclub.com`. No API keys or secrets are used.

## Deploy

```sh
npx wrangler d1 execute workersfoodclub-signups --remote --file=schema.sql   # first time only
npx wrangler secret put TURNSTILE_SECRET                                     # first time only
npx wrangler deploy
```

Cloudflare settings that live outside this folder: Always Use HTTPS is on, HSTS is on (6 months), and the zone has Email Sending enabled for `workersfoodclub.com` (SPF, DKIM and DMARC records).
Email Routing is on: mail to `hello@workersfoodclub.com` is forwarded to the owner's inbox, so replies to the signup emails are received.

## Known gaps

- Rate limiting is per IP and approximate; Turnstile covers signup and forgot-password, but login and resend are not behind it.
- Members cannot change their password or delete their account while logged in.
- No privacy policy page.

## Price list

- `GET /prices` is for logged-in members only (logged-out visitors go to `/login`). It lists items where `available=1`, ordered by `sort` then name.
- `GET /admin/items` is for users with `is_admin=1` (anyone else gets the 404 page). It adds, edits and deletes items through `POST /api/items/save` and `/api/items/delete`, which return 403 to non-admins.
- Prices are stored in pesewas (GH₵ × 100). The member price may be empty until it is set.
- Grant access with: `UPDATE users SET is_admin=1 WHERE email='...'`. The owner account has it.

### Item photos

- Admins add a photo per item on `/admin/items`. The browser shrinks it to at most 900 px as JPEG before upload; the server accepts JPEG, PNG or WebP (checked by file signature) up to 700 KB.
- Photos live in the R2 bucket `workersfoodclub-items` (binding `IMAGES`, key `items/<id>`). `GET /img/<id>` serves them to logged-in members only (unlisted items: admins only). The bucket is private; there is no public URL.

### Member roles

- `GET /admin/members` (admins only; 404 for everyone else) lists members and lets an admin promote or demote others via `POST /api/members/role`.
- Rules: you cannot change your own role, and only members with a verified email can be promoted. Role changes are logged (user ids only).
- Admin status is read from the database on every request, so a demotion takes effect immediately.

### Voting

- `/prices` and `/img/<id>` are public. Anyone can vote an item up once (`POST /api/items/vote`, toggles); pressing again removes the vote.
- Members vote as their account. Visitors vote as a random `vid` cookie (stored hashed). A visitor can clear cookies to vote again, so anonymous votes are capped at 30 per network per day (IP stored as a truncated hash) and the endpoint is rate limited. Treat counts as a signal, not a ballot.

### Account deletion

`POST /api/account/delete` (logged in, password required) deletes the user, their sessions, tokens and votes. The only remaining admin cannot delete their own account. Triggered by the "Delete my account" control on `/account`.

### Price list export

`GET /admin/items.csv` (admins only; 404 otherwise) downloads every item, listed or not, with retail benchmark, member price, listed flag, sort order and vote count. Cells starting with `=`, `+`, `-` or `@` are prefixed with an apostrophe so spreadsheets do not run them as formulas. Linked from `/admin/items`.

### Price list import

`POST /api/items/import` (admins only, JSON `{csv, dry?}`) reads the same CSV that `/admin/items.csv` exports. A `dry` call only counts changes. All rows are validated first and nothing is written if any row is invalid. Rows with an `id` update that item (only the columns present in the file), rows with an empty `id` are added, items missing from the file are untouched, and the `votes` column is ignored. Limits: 500 rows, 400 KB. The upload control is on `/admin/items` and asks for confirmation before applying.

### Audit log

Admin actions are appended to `audit_log` (actor id and email snapshot, action, target, detail): item create/update/delete with before-to-after values, photo upload/remove, CSV import and export, role grants and revokes, and an admin deleting their own account. `/admin/audit` (admins only) shows the latest 200. There is no edit or delete route; rows survive deletion of the admin's account because the email is stored as a snapshot. Writes are best-effort: a failed log write does not block the action.

### Self-service account management

On `/account` members can edit their name, household size and notes (`POST /api/account/update`), change their password (`/api/account/password`: needs the current password, signs out all other sessions, emails a notice) and change their email (`/api/account/email`: needs the current password; the new address is stored as `users.pending_email` and only replaces `email` when its link at `/confirm-email` is opened, within 24 hours; the old address gets a notice; an address already in use gets the same reply as a free one). Password and email endpoints share the login rate limiter.

### Session management (admin)

`/admin/sessions` (admins only; 404 otherwise) lists active login sessions grouped by member, with start and expiry times (start is derived from expiry minus the 30-day session length). `POST /api/sessions/revoke` deletes one session (`{id}` is its row id) or all of a member's sessions (`{user_id}`); the admin's own current session is never revoked. Both actions are written to the audit log. Session tokens and their hashes are never shown.

### Disabling accounts

`POST /api/members/disable` (admins only, `{id, disabled}`) sets `users.disabled`. Disabling deletes the member's sessions; `currentUser` ignores disabled users even if a session survived; login answers 403 after a correct password; password reset emails are not sent. Admins cannot disable themselves or another admin (remove admin first), and a disabled member cannot be made admin. Each change is written to the audit log. Controlled from `/admin/members`.

### Login history

Every login attempt for an existing account is recorded in `login_events`: result (`success`, `failed`, `locked`, `disabled`), a coarse device label parsed from the user agent (the raw user agent is not stored), the Cloudflare country, and the first six characters of a SHA-256 of the connection address (not reversible to an address). Rows older than 90 days are deleted on the next successful login, and a member's rows are deleted with their account. Members see their own latest 50 at `/account/logins`; admins see any member's at `/admin/members/<id>/logins` (404 for non-admins), and each admin view is written to the audit log. Attempts with an unknown email are not recorded.

### Announcements

`/announcements` lists published announcements for logged-in members (logged-out visitors are sent to the login page; pinned first, then newest, latest 50). Admins write them at `/admin/announcements` (`POST /api/announcements/save|delete`): title up to 120 characters, plain-text message up to 5,000 characters (HTML is escaped; a blank line starts a paragraph), a published flag (unpublish to hide without deleting) and a pin flag. Creating, updating and deleting are written to the audit log. The member nav shows an "Announcements" link. Nothing is emailed to members.

### Announcement emails

On `/admin/announcements` the "Email members when published" box (ticked by default for a new announcement) sends the title and message by email when the announcement is saved as published. Recipients are members with a verified email, an enabled account and `notify_announcements=1` (the default; members switch it off with the checkbox on `/account`, which also covers the admin who posts). Each announcement is emailed at most once: `emailed_at` is set before sending, and the box is replaced by "Emailed to members on <date>" afterwards. Drafts are never emailed. Mail goes out in the background through Cloudflare Email Sending, one message per member (names and addresses are not shared between recipients), to at most 500 members per announcement; there is no per-message delivery tracking or retry, and a failed send is only logged. The audit log records `announcement.email` with the recipient count.

#### One-click unsubscribe

Each announcement email carries `/unsubscribe?u=<id>&k=<key>`, where `k` is a random 32-byte key kept in `users.unsub_key` (created on the member's first announcement email, never changed, compared in constant time). Opening the link only shows a confirmation page; pressing its button POSTs to the same URL, sets `notify_announcements=0` and works without logging in or an Origin header. The link is never state-changing on GET, so mail scanners that prefetch links cannot unsubscribe anyone. The emails also carry `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers so mail apps can show their own unsubscribe button; if the email service rejects custom headers the message is sent without them. Wrong or missing keys give a generic 400 page, and both methods share the login rate limit. Members can turn emails back on with the checkbox on `/account`.

### Events calendar

`/events` lists published events for logged-in members (logged-out visitors go to the login page): upcoming events in date order under month headings, and the latest 20 past events in a collapsed "Past events" list. An event stays "upcoming" until 12 hours after its start time. Admins manage them at `/admin/events` (`POST /api/events/save|delete`): title (120 characters), date and time, optional place (200) and plain-text details (3,000), and a published flag. `starts_at` is stored as `YYYY-MM-DD HH:MM` exactly as entered, with no timezone, and the comparison with "now" uses UTC, so choose a convention for the club's time zone. Creating, updating and deleting are audited as `event.*`. The member nav has an "Events" link. There is no RSVP, end time, recurrence, reminder email or calendar (.ics) export.

#### Calendar export (.ics)

Logged-in members get an "Add to calendar" link on each event (`/events/<id>.ics`, published events only, 404 otherwise) and a "Download all upcoming events (.ics)" link (`/events.ics`, up to 100 events from 12 hours ago onward). Both need a login session, so they are downloads, not subscribable feeds: calendar apps cannot log in to refresh them. The files are RFC 5545 calendars with CRLF line endings, 75-octet line folding and escaped text. Start times are written as floating local times (no time zone), so a calendar app shows the same clock time wherever the member is. No end time is stored, so each event gets a default duration of one hour. The `UID` is `event-<id>@workersfoodclub.com`, so importing an event twice updates it in most apps instead of duplicating it. The description adds a "Members only" line with the `/events` link.

### Security headers, HEAD requests and audit retention

Every response (including redirects and errors) gets `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and a `Permissions-Policy` that turns off camera, microphone, location, payment and USB. The CSP allows only this site plus Cloudflare Turnstile (`challenges.cloudflare.com` for script, frame and connect) and forbids framing, `<base>`, plugins and form posts to other sites. It still allows inline scripts and styles (`'unsafe-inline'`), because the pages are single-file with inline code; moving to nonces would be the next step. The headers are set in the `SEC` object near the top of the `fetch` handler in `worker.js`. If a page ever breaks, check the browser console for "Content Security Policy" messages. `HEAD` requests now behave like `GET` without a body, except `/verify` and `/confirm-email`, which answer 200 without touching the token (a link scanner using HEAD must not use up a one-time link). The audit log deletes entries older than 365 days each time a new entry is written (HSTS is set at the Cloudflare edge, not in the Worker).
