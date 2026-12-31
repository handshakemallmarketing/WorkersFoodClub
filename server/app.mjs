/** Runs the Vercel-style handlers in api/ and the files in public/ on plain Node. */
import http from 'node:http';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { appEnvironment } from '../lib/app-environment.js';
import { apiCapabilityRegistry } from '../lib/api-capability-registry.js';
import { siteGate } from './site-gate.mjs';
import { compileRedirects, resolveRedirect } from '../lib/route-compat.js';

const BODY_LIMIT = 1024 * 1024;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

function decorate(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (value) => { if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', TYPES['.json']); res.end(JSON.stringify(value)); return res; };
  return res;
}

const refuse = (res, status, error) => res.status(status).json({ ok: false, error });

async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= BODY_LIMIT) chunks.push(chunk);
  }
  return size > BODY_LIMIT ? null : Buffer.concat(chunks).toString('utf8');
}

function parseBody(text, type = '') {
  if (!text) return undefined;
  if (type.includes('application/json')) return JSON.parse(text);
  if (type.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(text));
  return text;
}

export function createApp({ env, apiDir, publicDir, rewrites, redirects = [], extension = null, capabilityRegistry = apiCapabilityRegistry }) {
  const redirectTable = compileRedirects(redirects);
  const apiNames = new Set(readdirSync(apiDir).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)));

  async function handle(req, res) {
    // `//x` would parse as a host, and a bare `//` is not a valid URL at all: treat leading slashes as one.
    req.url = req.url.replace(/^\/{2,}/, '/');
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { return refuse(res, 400, 'BAD_REQUEST'); }
    let pathname = url.pathname;
    const externalPath = pathname;
    const moved = resolveRedirect(redirectTable, req.method, pathname, url.search);
    if (moved) {
      if (!(await siteGate(req, res, env))) return;
      const decision = capabilityRegistry.resolve({
        path: externalPath,
        effectivePath: new URL(moved.location, url).pathname,
        method: req.method,
        environment: appEnvironment(env),
        dispatcher: { kind: 'redirect', source: 'config/routes.json', ...redirectTable.get(pathname) },
      });
      if (!decision.ok) {
        if (decision.allow?.length) res.setHeader('Allow', decision.allow.join(', '));
        return refuse(res, decision.status, decision.error);
      }
      res.writeHead(moved.status, { Location: moved.location, 'Cache-Control': 'no-store' });
      return res.end();
    }
    const rule = rewrites.find((r) => r.source === pathname);
    if (rule) {
      const target = new URL(rule.destination, 'http://localhost');
      pathname = target.pathname;
      for (const [k, v] of target.searchParams) url.searchParams.set(k, v);
    }

    const isApi = pathname.startsWith('/api/');
    if (isApi && !appEnvironment(env)) return refuse(res, 503, 'APP_ENV_INVALID');
    if (!(await siteGate(req, res, env))) return;

    const extensionMatches = Boolean(extension?.matches(pathname));
    if (isApi || extensionMatches || capabilityRegistry.isRedirect(externalPath)) {
      const decision = capabilityRegistry.resolve({
        path: externalPath,
        effectivePath: pathname,
        query: url.searchParams,
        method: req.method,
        environment: appEnvironment(env),
        dispatcher: extensionMatches
          ? { kind: 'extension', source: extension.capabilitySource }
          : isApi
            ? { kind: 'handler', source: `api/${pathname.slice(5)}.js` }
            : { kind: 'static' },
      });
      if (!decision.ok) {
        if (decision.allow?.length) res.setHeader('Allow', decision.allow.join(', '));
        return refuse(res, decision.status, decision.error);
      }
    }

    // Optional mounted app (the club site). It claims only the exact paths it lists, so nothing else changes.
    if (extensionMatches) { req.url = pathname + url.search; return extension.handle(req, res); }

    if (isApi) {
      const name = pathname.slice(5);
      if (!apiNames.has(name)) return refuse(res, 404, 'NOT_FOUND');
      const module = await import(pathToFileURL(path.join(apiDir, `${name}.js`)).href);
      req.url = pathname + url.search;
      req.query = Object.fromEntries(url.searchParams);
      if (module.config?.api?.bodyParser !== false) {
        const text = await readBody(req);
        if (text === null) return refuse(res, 413, 'BODY_TOO_LARGE');
        try { req.body = parseBody(text, req.headers['content-type']); }
        catch { return refuse(res, 400, 'BODY_INVALID'); }
      }
      return module.default(req, res);
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return refuse(res, 405, 'METHOD_NOT_ALLOWED');
    let file;
    try { file = path.join(publicDir, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)); }
    catch { return refuse(res, 404, 'NOT_FOUND'); }
    if (file.includes('\0')) return refuse(res, 404, 'NOT_FOUND');
    if (!file.startsWith(publicDir + path.sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return refuse(res, 404, 'NOT_FOUND');
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(req.method === 'HEAD' ? undefined : readFileSync(file));
  }

  return http.createServer((req, res) => {
    decorate(res);
    handle(req, res).catch((error) => {
      console.error('request failed', { path: req.url?.split('?')[0], message: error?.message });
      if (res.headersSent) res.end();
      else refuse(res, 500, 'INTERNAL_ERROR');
    });
  });
}
