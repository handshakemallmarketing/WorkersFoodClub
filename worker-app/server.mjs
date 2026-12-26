// Node host for the ported Worker: turns HTTP requests into Fetch API Requests, hands them to worker.mjs, and wires its
// bindings to Postgres, the Cloudflare Email API, an S3 bucket and in-memory rate limits.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { makeDb, makeEmail, makeImages, makeLimiter } from './shim.mjs';

const MAX_BODY = 1_000_000;

const sha = (s) => crypto.createHash('sha256').update(s).digest();

/** Builds the request handler. `getWorker` is injected so tests can set PUBLIC_ORIGIN etc. before the Worker loads. */
export function createHandler(config, db, worker) {
  const env = {
    DB: db,
    EMAIL: makeEmail({ token: config.CF_API_TOKEN, accountId: config.CF_ACCOUNT_ID, mode: config.MAIL_MODE }),
    IMAGES: makeImages({
      bucket: config.S3_BUCKET, endpoint: config.S3_ENDPOINT, region: config.AWS_DEFAULT_REGION,
      accessKeyId: config.AWS_ACCESS_KEY_ID, secretAccessKey: config.AWS_SECRET_ACCESS_KEY, pathStyle: config.S3_PATH_STYLE === 'true',
    }),
    TURNSTILE_SECRET: config.TURNSTILE_SECRET,
    // The Worker's Cloudflare limits: signup 3/min, forgot-password 3/min, login 10/min.
    RL_SIGNUP: makeLimiter(3, 60),
    RL_FORGOT: makeLimiter(3, 60),
    RL_LOGIN: makeLimiter(10, 60),
  };
  const ctx = { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); } };
  const gate = config.SITE_PASSWORD ? sha(config.SITE_PASSWORD) : null;

  return async function handle(req, res) {
    try {
      if (req.url === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }

      if (gate) {
        const m = /^Basic (.+)$/.exec(req.headers.authorization || '');
        const given = m ? Buffer.from(m[1], 'base64').toString().split(':').slice(1).join(':') : '';
        if (!crypto.timingSafeEqual(sha(given), gate)) {
          res.writeHead(401, { 'www-authenticate': 'Basic realm="Workers Food Club test copy"', 'content-type': 'text/plain' });
          return res.end('Password required');
        }
      }

      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > MAX_BODY) { res.writeHead(413); return res.end('Too large'); } chunks.push(c); }

      // The Worker trusted Cloudflare's cf-connecting-ip. Here the platform proxy sets x-real-ip; anything a client sent is discarded.
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (k !== 'cf-connecting-ip' && v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      headers.set('cf-connecting-ip', String(req.headers['x-real-ip'] || req.socket.remoteAddress || 'unknown'));
      const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      const request = new Request(`${proto}://${req.headers.host}${req.url}`, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined });

      const response = await worker.fetch(request, env, ctx);

      const out = {};
      for (const [k, v] of response.headers) if (k !== 'set-cookie') out[k] = v;
      const cookies = response.headers.getSetCookie();
      if (cookies.length) out['set-cookie'] = cookies;
      res.writeHead(response.status, out);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      console.error('request failed:', e?.code || '', e?.message || e);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('Something went wrong.');
    }
  };
}

export async function migrate(pool) {
  const sql = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  await pool.query(sql);
}

export function makePool(connectionString) {
  const pool = new pg.Pool({
    connectionString, max: Number(process.env.DATABASE_POOL_MAX) || 10, connectionTimeoutMillis: 5_000, idleTimeoutMillis: 30_000,
    query_timeout: 15_000, options: '-c search_path=club',
  });
  pool.on('error', (e) => console.error('database pool error', { code: e?.code, message: e?.message }));
  return pool;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is required'); process.exit(1); }
  if (!process.env.PUBLIC_ORIGIN) { console.error('PUBLIC_ORIGIN is required (the https address people use, no trailing slash)'); process.exit(1); }
  const pool = makePool(process.env.DATABASE_URL);
  await migrate(pool);
  const { default: worker } = await import('./worker.mjs');
  const server = http.createServer(createHandler(process.env, makeDb(pool), worker));
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, () => console.log(`workers food club listening on ${port}, origin ${process.env.PUBLIC_ORIGIN}, mail ${process.env.MAIL_MODE || 'send'}${process.env.SITE_PASSWORD ? ', password-gated' : ''}`));
  const stop = () => server.close(() => pool.end().finally(() => process.exit(0)));
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
