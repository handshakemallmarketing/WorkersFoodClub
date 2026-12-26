// Production server for Railway: static files from public/, the /api/* handlers, the scheduled calls and
// the health check. `node server.mjs` (pnpm start). Configuration is entirely environment variables:
//   PORT (set by Railway), APP_ENV, DATABASE_URL, CRON_SECRET, SITE_PASSWORD (optional private-site gate),
//   CRON_ENABLED=false to turn the scheduler off, TRUST_PROXY_HOPS (default 1).
import http from 'node:http';
import { access, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyRuntimeEnvironment } from './lib/runtime-env.js';
import {
  CRONS, apiName, clientAddress, cronMatches, decorateResponse, gateCookieValue, hasGateCookie, parseBody,
  queryObject, readBody, rewrite, safeEqual,
} from './lib/http-runtime.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.map': 'application/json; charset=utf-8',
};

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  res.end(body);
};

const PLATFORM_AUTH_ROUTES = new Set(['preview-session', 'paystack-rehearsal']);
const GATE_PAGE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private site</title>'
  + '<p>This site is private.</p><form method="post" action="/_site-gate"><input type="password" name="password" autocomplete="current-password" autofocus required> <button type="submit">Enter</button></form>';

export function createApp({ env = process.env, publicDir = path.join(here, 'public'), apiDir = path.join(here, 'api'), log = console } = {}) {
  const hops = Number(env.TRUST_PROXY_HOPS) || 1;
  const gatePassword = env.SITE_PASSWORD || '';
  const modules = new Map();

  async function loadHandler(name) {
    if (modules.has(name)) return modules.get(name);
    const file = path.join(apiDir, `${name}.js`);
    try { await access(file); } catch { modules.set(name, null); return null; }
    const mod = await import(pathToFileURL(file).href);
    const entry = typeof mod.default === 'function' ? { handler: mod.default, parseBody: mod.config?.api?.bodyParser !== false } : null;
    modules.set(name, entry);
    return entry;
  }

  async function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { return send(res, 400, 'Bad Request'); }
    if (rel.includes('\0')) return send(res, 400, 'Bad Request');
    if (rel === '/') rel = '/index.html';
    let file = path.resolve(publicDir, `.${rel}`);
    if (file !== publicDir && !file.startsWith(publicDir + path.sep)) return send(res, 404, 'Not Found');
    let info = await stat(file).catch(() => null);
    if (info?.isDirectory()) { file = path.join(file, 'index.html'); info = await stat(file).catch(() => null); }
    if (!info?.isFile()) return send(res, 404, 'Not Found');
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'public, max-age=0, must-revalidate', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  async function serveApi(req, res, name, search) {
    const entry = await loadHandler(name);
    if (!entry) return send(res, 404, JSON.stringify({ ok: false, error: 'NOT_FOUND' }), { 'Content-Type': 'application/json; charset=utf-8' });
    req.url = `/api/${name}${search}`; // handlers read the rewritten URL (the probe paths depend on it)
    req.headers['x-forwarded-for'] = clientAddress(req, hops);
    req.query = queryObject(new URLSearchParams(search));
    decorateResponse(res);
    if (entry.parseBody) {
      try { req.body = parseBody(await readBody(req), req.headers['content-type']); }
      catch (error) { return res.status(error.status || 400).json({ ok: false, error: error.message }); }
    }
    try { await entry.handler(req, res); }
    catch (error) {
      log.error?.(`handler ${name} threw`, error?.message);
      if (!res.headersSent) res.status(500).json({ ok: false, error: 'INTERNAL_ERROR' }); else res.end();
    }
  }

  async function handle(req, res) {
    const { pathname, search } = rewrite(req.url);
    if (pathname === '/healthz') return send(res, 200, 'ok', { 'Content-Type': 'text/plain; charset=utf-8' });

    if (gatePassword) {
      if (pathname === '/_site-gate' && req.method === 'POST') {
        const form = parseBody(await readBody(req), req.headers['content-type']);
        if (form && safeEqual(form.password ?? '', gatePassword)) {
          return send(res, 303, '', { Location: '/', 'Set-Cookie': `wfc_site=${gateCookieValue(gatePassword)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` });
        }
        return send(res, 401, GATE_PAGE, { 'Content-Type': 'text/html; charset=utf-8' });
      }
      const scheduled = env.CRON_SECRET && safeEqual(req.headers.authorization || '', `Bearer ${env.CRON_SECRET}`) && pathname.startsWith('/api/');
      if (!scheduled && !hasGateCookie(req, gatePassword)) return send(res, 401, GATE_PAGE, { 'Content-Type': 'text/html; charset=utf-8' });
    }

    const name = apiName(pathname);
    // These handlers relied on Vercel's deployment authentication instead of their own. Without the
    // site gate in front of them, a preview-like Railway environment must not serve them at all.
    if (name && PLATFORM_AUTH_ROUTES.has(name) && !gatePassword && ['preview', 'development'].includes(env.VERCEL_ENV)) {
      return send(res, 503, JSON.stringify({ ok: false, error: 'PREVIEW_ROUTE_REQUIRES_SITE_PASSWORD' }), { 'Content-Type': 'application/json; charset=utf-8' });
    }
    if (name) return serveApi(req, res, name, search);
    if (pathname.startsWith('/api/')) return send(res, 404, JSON.stringify({ ok: false, error: 'NOT_FOUND' }), { 'Content-Type': 'application/json; charset=utf-8' });
    return serveStatic(req, res, pathname);
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      log.error?.('request failed', error?.message);
      if (!res.headersSent) send(res, 500, 'Internal Server Error'); else res.end();
    });
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  return server;
}

/** Calls each scheduled path on this server once per matching UTC minute. Returns a stop function. */
export function startScheduler({ env = process.env, port, log = console, now = () => new Date(), fetchImpl = fetch } = {}) {
  if (env.CRON_ENABLED === 'false') return () => {};
  if (!env.CRON_SECRET) { log.warn?.('scheduler off: CRON_SECRET is not set'); return () => {}; }
  let lastMinute = '';
  const tick = async () => {
    const at = now();
    const key = at.toISOString().slice(0, 16);
    if (key === lastMinute) return;
    lastMinute = key;
    for (const job of CRONS) {
      if (!cronMatches(job.schedule, at)) continue;
      try {
        const r = await fetchImpl(`http://127.0.0.1:${port}${job.path}`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` }, signal: AbortSignal.timeout(120_000) });
        log.info?.(`cron ${job.path} -> ${r.status}`);
      } catch (error) { log.error?.(`cron ${job.path} failed: ${error?.message}`); }
    }
  };
  const timer = setInterval(tick, 20_000);
  timer.unref?.();
  return () => clearInterval(timer);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  applyRuntimeEnvironment(process.env);
  const port = Number(process.env.PORT) || 3000;
  const server = createApp();
  server.listen(port, '0.0.0.0', () => {
    console.info(`listening on ${port} (${process.env.APP_ENV || 'APP_ENV unset'})`);
    startScheduler({ port });
  });
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => process.exit(0)));
}
