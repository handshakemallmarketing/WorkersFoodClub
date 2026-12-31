// Mounts the club site (the ported Cloudflare Worker) inside the main application's HTTP server, on the same origin.
// OFF unless CLUB_SITE_ENABLED=true. It only claims the paths listed here; every other path still goes to the main app.
// "/" always stays with the main application. Membership enrollment is /join only: the club's own signup is retired (POST /api/signup answers 410).
// Members enter the club pages through the main member session (POST /api/club-session), see bridge.mjs.
import pg from 'pg';
import { createHandler, migrate, makePool } from './server.mjs';
import { makeDb } from './shim.mjs';
import { clubSession, clubSessionCheck, clubSessionEnd, endMemberSessions, enforceMembership } from './bridge.mjs';
import { createEmployeeAccess } from './employee-access.mjs';
import { createCrosswalkReview } from './crosswalk-review.mjs';

const EXACT = new Set(['/account', '/account/logins', '/announcements', '/events', '/events.ics', '/forgot', '/login', '/prices', '/privacy', '/reset', '/unsubscribe', '/verify', '/confirm-email',
  '/admin/announcements', '/admin/audit', '/admin/events', '/admin/items', '/admin/items.csv', '/admin/members', '/admin/sessions',
  '/api/account/delete', '/api/account/email', '/api/account/notify', '/api/account/password', '/api/account/update', '/api/announcements/delete', '/api/announcements/save',
  '/api/events/delete', '/api/events/save', '/api/forgot', '/api/items/delete', '/api/items/image', '/api/items/import', '/api/items/save', '/api/items/vote', '/api/login', '/api/logout',
  '/api/me', '/api/members/disable', '/api/members/role', '/api/resend-verification', '/api/reset', '/api/sessions/revoke', '/api/signup', '/api/club-session', '/api/club-session-check', '/api/club-session-end', '/api/club-employee-session', '/api/club-employee-logout', '/admin/crosswalk', '/api/crosswalk/confirm']);
const PATTERNS = [/^\/events\/\d+\.ics$/, /^\/img\/\d+$/, /^\/admin\/members\/\d+\/logins$/];

export function clubMatches(pathname) {
  return EXACT.has(pathname) || PATTERNS.some((r) => r.test(pathname));
}

/** Returns null when disabled. Otherwise {matches(pathname), handle(req,res), close()}. */
export async function mountClub(env, { worker, employeeMode, verifyOidc } = {}) {
  if (env.CLUB_SITE_ENABLED !== 'true') return null;
  if (!env.DATABASE_URL) throw new Error('CLUB_SITE_ENABLED needs DATABASE_URL');
  if (!env.PUBLIC_ORIGIN) throw new Error('CLUB_SITE_ENABLED needs PUBLIC_ORIGIN (the exact https origin people use; the club site checks the Origin header against it)');
  const pool = makePool(env.DATABASE_URL);
  const lock = await pool.connect();
  try { await lock.query('SELECT pg_advisory_lock(7204002)'); await migrate(lock); } finally { await lock.query('SELECT pg_advisory_unlock(7204002)').catch(() => {}); lock.release(); }
  const w = worker || (await import('./worker.mjs')).default;
  // the main app's own gate already ran; do not ask for the password twice
  const { SITE_PASSWORD, ...config } = env;
  const inner = createHandler(config, makeDb(pool), w);
  const origin = env.PUBLIC_ORIGIN;
  const employees = createEmployeeAccess({ pool, env, mode: employeeMode, verifyOidc });
  employees.install();
  const crosswalk = createCrosswalkReview({ pool, employees, origin });
  const handle = async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/api/club-session') return clubSession(pool, req, res, { origin });
    if (pathname === '/api/club-session-check') return clubSessionCheck(pool, req, res, { origin });
    if (pathname === '/api/club-session-end') return clubSessionEnd(pool, req, res, { origin });
    // the account page's own logout also ends the member session behind a bridged club session, so the two never disagree
    // Fail closed: when the canonical revocation cannot be completed, answer with an explicit error and do NOT run the legacy logout. The cookie and
    // the club session row stay in place, so a retry finds the same member session and finishes (revocation and deletion are both idempotent).
    if (pathname === '/api/logout' && req.method === 'POST' && req.headers.origin === origin) {
      try { await endMemberSessions(pool, req); } catch (e) {
        console.error('logout could not end the member session', { code: e?.code });
        res.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store', 'retry-after': '2' });
        return res.end(JSON.stringify({ error: 'LOGOUT_NOT_COMPLETED', message: 'We could not sign you out completely. You are still signed in; please try again.', retry: true }));
      }
    }
    if (pathname === '/api/club-employee-session') { try { return await employees.enter(req, res, { origin }); } catch (e) { console.error('employee entry failed', { code: e?.code }); res.writeHead(503, { 'content-type': 'application/json' }); return res.end('{"error":"EMPLOYEE_ENTRY_FAILED"}'); } }
    if (pathname === '/api/club-employee-logout') return employees.leave(req, res, { origin });
    if (pathname === '/api/signup') { res.writeHead(410, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify({ error: 'Membership enrollment is at /join.', redirect: '/join' })); }
    try { await employees.annotate(req); } catch (e) { console.error('employee check failed', { code: e?.code }); delete req.headers['x-club-employee']; }
    if (pathname === '/admin/crosswalk' || pathname === '/api/crosswalk/confirm') { try { return await crosswalk.handle(req, res, pathname); } catch (e) { console.error('crosswalk review failed', { code: e?.code }); res.writeHead(503, { 'content-type': 'text/plain' }); return res.end('Please try again shortly.'); } }
    try { await enforceMembership(pool, req); } catch (e) { console.error('membership check failed', { code: e?.code }); res.writeHead(503, { 'content-type': 'text/plain' }); return res.end('Please try again shortly.'); }
    return inner(req, res);
  };
  return { capabilitySource: 'worker-app/mount.mjs', matches: clubMatches, handle, close: () => pool.end() };
}
