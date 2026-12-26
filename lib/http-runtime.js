// HTTP plumbing for the Railway server: routing, the request/response shape the handlers were written for,
// client-address normalisation, and the cron schedule. No I/O at import time.
import { createHmac, timingSafeEqual } from 'node:crypto';

/** Pretty URLs and the older probe paths (these used to be rewrites in vercel.json). */
export const REWRITES = Object.freeze({
  '/employee': '/employee.html',
  '/catalog-admin': '/catalog-admin.html',
  '/operator-fulfillment': '/operator-fulfillment.html',
  '/settings': '/settings.html',
  '/workforce': '/workforce.html',
  '/broadcast': '/broadcast.html',
  '/promotions': '/promotions.html',
  '/join': '/join.html',
  '/apply': '/join.html',
  '/activate': '/activate.html',
  '/household': '/household.html',
  '/api/build-info': '/api/db-health?probe=build-info',
  '/api/auth-readiness': '/api/db-health?probe=identity-readiness',
  '/api/auth-client-config': '/api/db-health?probe=auth-client-config',
  '/api/identity-subject': '/api/db-health?probe=identity-subject',
});

/** Scheduled calls (these used to be crons in vercel.json). UTC. Each is sent with `Authorization: Bearer $CRON_SECRET`. */
export const CRONS = Object.freeze([
  Object.freeze({ path: '/api/membership-renewal-cron', schedule: '0 6 * * *' }),
  Object.freeze({ path: '/api/offer-intent-purge', schedule: '0 4 * * *' }),
]);

export const MAX_BODY_BYTES = 1024 * 1024;
const API_NAME = /^[a-z0-9][a-z0-9-]*$/;

/** Applies REWRITES and splits the result. Returns { pathname, search }. */
export function rewrite(rawUrl) {
  const url = new URL(rawUrl, 'http://local');
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const target = REWRITES[pathname];
  if (!target) return { pathname, search: url.search };
  const [p, s = ''] = target.split('?');
  const merged = new URLSearchParams(s);
  for (const [k, v] of url.searchParams) if (!merged.has(k)) merged.append(k, v);
  const search = merged.toString();
  return { pathname: p, search: search ? `?${search}` : '' };
}

/** '/api/foo-bar' -> 'foo-bar'; null when it is not a well-formed API path. */
export function apiName(pathname) {
  const m = /^\/api\/([^/]+)$/.exec(pathname);
  return m && API_NAME.test(m[1]) ? m[1] : null;
}

/** The address of the connecting client: the entry `hops` places from the right of X-Forwarded-For. */
export function clientAddress(req, hops = 1) {
  const parts = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  const pick = parts.length >= hops ? parts[parts.length - hops] : parts[0];
  return pick || req.socket?.remoteAddress || '';
}

export function queryObject(searchParams) {
  const out = {};
  for (const [k, v] of searchParams) {
    if (k in out) out[k] = [].concat(out[k], v); else out[k] = v;
  }
  return out;
}

export function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0; let failed = false;
    req.on('data', (c) => {
      if (failed) return; // keep draining so the 413 can be delivered, but stop buffering
      size += c.length;
      if (size > limit) { failed = true; chunks.length = 0; reject(Object.assign(new Error('BODY_TOO_LARGE'), { status: 413 })); return; }
      chunks.push(c);
    });
    req.on('end', () => { if (!failed) resolve(Buffer.concat(chunks)); });
    req.on('error', reject);
  });
}

export function parseBody(buffer, contentType = '') {
  if (!buffer.length) return undefined;
  const type = String(contentType).toLowerCase();
  if (type.includes('application/json')) {
    try { return JSON.parse(buffer.toString('utf8')); } catch { throw Object.assign(new Error('INVALID_JSON'), { status: 400 }); }
  }
  if (type.includes('application/x-www-form-urlencoded')) return queryObject(new URLSearchParams(buffer.toString('utf8')));
  if (type.startsWith('text/')) return buffer.toString('utf8');
  return buffer;
}

/** Adds status()/json()/send()/redirect() to a Node response. */
export function decorateResponse(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => {
    if (!res.hasHeader('content-type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
    return res;
  };
  res.send = (body) => {
    if (body !== null && typeof body === 'object' && !Buffer.isBuffer(body)) return res.json(body);
    res.end(body);
    return res;
  };
  res.redirect = (a, b) => {
    const [code, location] = typeof a === 'number' ? [a, b] : [307, a];
    res.statusCode = code; res.setHeader('Location', location); res.end();
    return res;
  };
  return res;
}

// ---- cron -----------------------------------------------------------------------------------------------
function fieldMatches(field, value, min, max) {
  return field.split(',').some((part) => {
    const [range, stepText] = part.split('/');
    const step = stepText ? Number(stepText) : 1;
    if (!Number.isInteger(step) || step < 1) return false;
    let lo = min; let hi = max;
    if (range !== '*') {
      const [a, b] = range.split('-');
      lo = Number(a); hi = b === undefined ? (stepText ? max : lo) : Number(b);
    }
    return Number.isInteger(lo) && Number.isInteger(hi) && value >= lo && value <= hi && (value - lo) % step === 0;
  });
}

/** Five-field cron (minute hour day-of-month month day-of-week), evaluated in UTC. */
export function cronMatches(expression, date) {
  const f = String(expression).trim().split(/\s+/);
  if (f.length !== 5) return false;
  const [mi, h, dom, mo, dow] = f;
  return fieldMatches(mi, date.getUTCMinutes(), 0, 59) && fieldMatches(h, date.getUTCHours(), 0, 23)
    && fieldMatches(dom, date.getUTCDate(), 1, 31) && fieldMatches(mo, date.getUTCMonth() + 1, 1, 12)
    && fieldMatches(dow, date.getUTCDay(), 0, 6);
}

// ---- optional password gate for a private test site (SITE_PASSWORD) ---------------------------------------
export function gateCookieValue(password) {
  return createHmac('sha256', String(password)).update('workers-food-club:site-gate:v1').digest('hex');
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function hasGateCookie(req, password) {
  const m = /(?:^|;\s*)wfc_site=([0-9a-f]{64})(?:;|$)/.exec(String(req.headers.cookie || ''));
  return Boolean(m) && safeEqual(m[1], gateCookieValue(password));
}
