// Mounts the club site (the ported Cloudflare Worker) inside the main application's HTTP server, on the same origin.
// OFF unless CLUB_SITE_ENABLED=true. It only claims the paths listed here; every other path still goes to the main app.
// "/" is the one collision: CLUB_HOME=club gives it to the club home page (the live domain's current home page), anything else keeps the main app's.
import pg from 'pg';
import { createHandler, migrate, makePool } from './server.mjs';
import { makeDb } from './shim.mjs';

const EXACT = new Set(['/account', '/account/logins', '/announcements', '/events', '/events.ics', '/forgot', '/login', '/prices', '/privacy', '/reset', '/unsubscribe', '/verify', '/confirm-email',
  '/admin/announcements', '/admin/audit', '/admin/events', '/admin/items', '/admin/items.csv', '/admin/members', '/admin/sessions',
  '/api/account/delete', '/api/account/email', '/api/account/notify', '/api/account/password', '/api/account/update', '/api/announcements/delete', '/api/announcements/save',
  '/api/events/delete', '/api/events/save', '/api/forgot', '/api/items/delete', '/api/items/image', '/api/items/import', '/api/items/save', '/api/items/vote', '/api/login', '/api/logout',
  '/api/me', '/api/members/disable', '/api/members/role', '/api/resend-verification', '/api/reset', '/api/sessions/revoke', '/api/signup']);
const PATTERNS = [/^\/events\/\d+\.ics$/, /^\/img\/\d+$/, /^\/admin\/members\/\d+\/logins$/];

export function clubMatches(pathname, { clubHome = false } = {}) {
  if (pathname === '/') return clubHome;
  return EXACT.has(pathname) || PATTERNS.some((r) => r.test(pathname));
}

/** Returns null when disabled. Otherwise {matches(pathname), handle(req,res), close()}. */
export async function mountClub(env, { worker } = {}) {
  if (env.CLUB_SITE_ENABLED !== 'true') return null;
  if (!env.DATABASE_URL) throw new Error('CLUB_SITE_ENABLED needs DATABASE_URL');
  if (!env.PUBLIC_ORIGIN) throw new Error('CLUB_SITE_ENABLED needs PUBLIC_ORIGIN (the exact https origin people use; the club site checks the Origin header against it)');
  const pool = makePool(env.DATABASE_URL);
  const lock = await pool.connect();
  try { await lock.query('SELECT pg_advisory_lock(7204002)'); await migrate(lock); } finally { await lock.query('SELECT pg_advisory_unlock(7204002)').catch(() => {}); lock.release(); }
  const w = worker || (await import('./worker.mjs')).default;
  // the main app's own gate already ran; do not ask for the password twice
  const { SITE_PASSWORD, ...config } = env;
  const handle = createHandler(config, makeDb(pool), w);
  const clubHome = env.CLUB_HOME === 'club';
  return { matches: (pathname) => clubMatches(pathname, { clubHome }), handle, close: () => pool.end() };
}
