-- D1 schema for workersfoodclub.com (database: workersfoodclub-signups).
-- Matches what is live. Apply to a fresh database with:
--   wrangler d1 execute workersfoodclub-signups --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  party_size INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  pw_hash TEXT NOT NULL,
  pw_salt TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  email_verified INTEGER NOT NULL DEFAULT 0
);

-- Login sessions. token_hash is the SHA-256 of the cookie value; the raw token is never stored.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

-- One-time links for email verification (purpose = 'verify') and password reset (purpose = 'reset').
CREATE TABLE IF NOT EXISTS tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- Added with the members-only price list
-- ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  benchmark_pesewas INTEGER,
  member_pesewas INTEGER,
  available INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Make a member an item editor: UPDATE users SET is_admin=1 WHERE email='...';

-- Item photos live in R2 (binding IMAGES). items.image_v counts uploads and busts the browser cache.
-- ALTER TABLE items ADD COLUMN image_v INTEGER NOT NULL DEFAULT 0;

-- Item votes (public: members vote as u:<id>, visitors as a:<hash of a cookie>)
CREATE TABLE IF NOT EXISTS votes (
  item_id INTEGER NOT NULL, voter TEXT NOT NULL, ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (item_id, voter)
);
CREATE INDEX IF NOT EXISTS votes_ip ON votes (ip_hash, created_at);

-- Audit log of administrator actions (append-only from the site; read at /admin/audit)
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  actor_id INTEGER, actor_email TEXT NOT NULL,
  action TEXT NOT NULL, target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT ''
);

-- Email change: the new address waits here until its confirmation link (token purpose 'newemail') is opened.
-- ALTER TABLE users ADD COLUMN pending_email TEXT;

-- Disable switch: a disabled user is signed out everywhere and cannot log in or reset a password.
-- ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;

-- Sign-in history (success, failed, locked, disabled) for existing accounts; pruned after 90 days.
CREATE TABLE IF NOT EXISTS login_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now')), result TEXT NOT NULL,
  device TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', net TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS login_events_user ON login_events (user_id, id);

-- Members-only announcements, posted by admins at /admin/announcements.
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 1, pinned INTEGER NOT NULL DEFAULT 0,
  author_email TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT
);

-- Announcement emails: per-member opt-out, and when an announcement was emailed (so it is sent once).
-- ALTER TABLE users ADD COLUMN notify_announcements INTEGER NOT NULL DEFAULT 1;
-- ALTER TABLE announcements ADD COLUMN emailed_at TEXT;

-- One-click unsubscribe: random per-member key used in announcement email links.
-- ALTER TABLE users ADD COLUMN unsub_key TEXT;

-- Members-only events calendar, managed at /admin/events. starts_at is 'YYYY-MM-DD HH:MM' in the event's local time (no timezone stored).
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, starts_at TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS events_start ON events (published, starts_at);
