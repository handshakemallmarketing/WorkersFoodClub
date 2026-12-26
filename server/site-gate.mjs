/**
 * Shared password for every deployment that is not exactly the live one. Returns true when the
 * request may continue. Uses its own cookie: the Authorization header belongs to the app.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { appEnvironment } from '../lib/app-environment.js';

const COOKIE = 'wfc_site_gate';
const LOGIN_PATH = '/_site-gate';
/** Has its own Bearer secret, and the scheduled job cannot fill in a form. */
const OPEN_PATHS = new Set(['/api/membership-renewal-cron', '/api/offer-intent-purge']);

const sign = (password, value) => createHmac('sha256', password).update(value).digest();
const same = (a, b) => a.length === b.length && timingSafeEqual(a, b);

function cookieValue(req) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return rest.join('=');
  }
  return '';
}

function page(res, status, message) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test site</title><p>${message}</p><form method="post" action="${LOGIN_PATH}"><input type="password" name="password" aria-label="Password" required autofocus> <button>Enter</button></form>`);
  return false;
}

async function submittedPassword(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > 4096) return ''; chunks.push(chunk); }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8')).get('password') || '';
}

export async function siteGate(req, res, env) {
  if (appEnvironment(env) === 'production') return true;
  const { pathname } = new URL(req.url, 'http://localhost');
  if (OPEN_PATHS.has(pathname)) return true;
  const password = env.SITE_PASSWORD;
  if (!password) return page(res, 503, 'This site is closed: no password is configured.');
  const token = sign(password, COOKIE).toString('hex');
  if (pathname === LOGIN_PATH && req.method === 'POST') {
    const given = await submittedPassword(req);
    if (!same(sign(password, given), sign(password, password))) return page(res, 401, 'Wrong password.');
    res.statusCode = 303;
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax`);
    res.setHeader('Location', '/');
    res.end();
    return false;
  }
  if (same(Buffer.from(cookieValue(req)), Buffer.from(token))) return true;
  return page(res, 401, 'This is a private test site.');
}
