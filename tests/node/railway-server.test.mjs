import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyRuntimeEnvironment } from '../../lib/runtime-env.js';
import { requireProductionApplicationAccess } from '../../lib/production-access-policy.js';
import { CRONS, REWRITES, apiName, clientAddress, cronMatches, parseBody, rewrite } from '../../lib/http-runtime.js';
import { createApp, startScheduler } from '../../server.mjs';

test('APP_ENV maps to the runtime names handlers read; unknown or unset stays unmapped', () => {
  const env = (extra) => { const e = { VERCEL_ENV: 'stale', ...extra }; applyRuntimeEnvironment(e); return e; };
  assert.equal(env({ APP_ENV: 'production' }).VERCEL_ENV, 'production');
  assert.equal(env({ APP_ENV: 'test' }).VERCEL_ENV, 'preview');
  assert.equal(env({ APP_ENV: 'Staging' }).VERCEL_ENV, 'preview');
  assert.equal(env({ APP_ENV: 'development' }).VERCEL_ENV, 'development');
  assert.equal(env({}).VERCEL_ENV, undefined);
  assert.equal(env({ APP_ENV: 'prod' }).VERCEL_ENV, undefined, 'a typo must not become production or preview');
  assert.equal(env({ RAILWAY_GIT_COMMIT_SHA: 'a'.repeat(40) }).VERCEL_GIT_COMMIT_SHA, 'a'.repeat(40));
  assert.equal(env({ RAILWAY_PUBLIC_DOMAIN: 'x.up.railway.app' }).VERCEL_URL, 'x.up.railway.app');
});

test('Railway production keeps the exact-commit authorization; other Railway environments do not need it', () => {
  const sha = 'b'.repeat(40);
  const base = { PRODUCTION_APPLICATION_ACCESS_ENABLED: 'true', RAILWAY_ENVIRONMENT_ID: 'env', APP_ENV: 'production' };
  assert.equal(requireProductionApplicationAccess({ ...base }).error, 'PRODUCTION_APPLICATION_ACCESS_SHA_UNVERIFIED');
  assert.equal(requireProductionApplicationAccess({ ...base, PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA: sha, RAILWAY_GIT_COMMIT_SHA: 'c'.repeat(40) }).error, 'PRODUCTION_APPLICATION_ACCESS_SHA_UNAUTHORIZED');
  assert.equal(requireProductionApplicationAccess({ ...base, PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA: sha, RAILWAY_GIT_COMMIT_SHA: sha }).ok, true);
  for (const variant of ['Production', ' production ', 'PRODUCTION']) {
    const e = { ...base, APP_ENV: variant }; applyRuntimeEnvironment(e);
    assert.equal(e.VERCEL_ENV, 'production');
    assert.equal(requireProductionApplicationAccess(e).error, 'PRODUCTION_APPLICATION_ACCESS_SHA_UNVERIFIED', `${JSON.stringify(variant)} must not bypass the commit check`);
  }
  assert.equal(requireProductionApplicationAccess({ ...base, APP_ENV: 'test' }).ok, true);
  assert.equal(requireProductionApplicationAccess({ ...base, PRODUCTION_APPLICATION_ACCESS_ENABLED: 'false', APP_ENV: 'test' }).error, 'PRODUCTION_APPLICATION_ACCESS_DISABLED');
});

test('rewrites, api names, client address, bodies', () => {
  assert.deepEqual(rewrite('/join/'), { pathname: '/join.html', search: '' });
  assert.deepEqual(rewrite('/api/build-info?x=1'), { pathname: '/api/db-health', search: '?probe=build-info&x=1' });
  assert.equal(Object.keys(REWRITES).length, 15);
  assert.equal(apiName('/api/member-offers'), 'member-offers');
  for (const bad of ['/api/', '/api/../x', '/api/a/b', '/api/.env', '/api/A']) assert.equal(apiName(bad), null, bad);
  assert.equal(clientAddress({ headers: { 'x-forwarded-for': '6.6.6.6, 1.2.3.4' } }), '1.2.3.4', 'a client-supplied leading entry is ignored');
  assert.equal(clientAddress({ headers: {}, socket: { remoteAddress: '9.9.9.9' } }), '9.9.9.9');
  assert.deepEqual(parseBody(Buffer.from('{"a":1}'), 'application/json'), { a: 1 });
  assert.deepEqual(parseBody(Buffer.from('a=1&a=2&b=x'), 'application/x-www-form-urlencoded'), { a: ['1', '2'], b: 'x' });
  assert.equal(parseBody(Buffer.alloc(0), 'application/json'), undefined);
  assert.throws(() => parseBody(Buffer.from('{'), 'application/json'), /INVALID_JSON/);
});

test('cron expressions (UTC) and the registered schedule', () => {
  assert.ok(cronMatches('0 6 * * *', new Date('2026-12-26T06:00:30Z')));
  assert.ok(!cronMatches('0 6 * * *', new Date('2026-12-26T06:01:00Z')));
  assert.ok(cronMatches('*/15 * * * *', new Date('2026-12-26T10:45:00Z')));
  assert.ok(cronMatches('0 4 * * 1-5', new Date('2026-12-28T04:00:00Z')) && !cronMatches('0 4 * * 1-5', new Date('2026-12-27T04:00:00Z')));
  assert.deepEqual(CRONS.map((c) => c.path).sort(), ['/api/membership-renewal-cron', '/api/offer-intent-purge']);
});

async function withApp(options, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'app-'));
  fs.mkdirSync(path.join(root, 'public')); fs.mkdirSync(path.join(root, 'api'));
  fs.writeFileSync(path.join(root, 'public', 'index.html'), '<h1>home</h1>');
  fs.writeFileSync(path.join(root, 'public', 'join.html'), '<h1>join</h1>');
  fs.writeFileSync(path.join(root, 'secret.txt'), 'nope');
  fs.writeFileSync(path.join(root, 'api', 'echo.js'),
    `export default async function h(req,res){res.status(200).json({method:req.method,query:req.query,body:req.body,ip:req.headers['x-forwarded-for'],auth:req.headers.authorization||null});}`);
  fs.writeFileSync(path.join(root, 'api', 'raw.js'),
    `export const config={api:{bodyParser:false}};export default async function h(req,res){const c=[];for await(const x of req)c.push(x);res.status(200).json({raw:Buffer.concat(c).toString(),parsed:req.body===undefined});}`);
  fs.writeFileSync(path.join(root, 'api', 'db-health.js'), `export default async function h(req,res){res.status(200).json({url:req.url,probe:new URL(req.url,'http://x').searchParams.get('probe')});}`);
  fs.writeFileSync(path.join(root, 'api', 'boom.js'), `export default async function h(){throw new Error('secret detail');}`);
  const server = createApp({ publicDir: path.join(root, 'public'), apiDir: path.join(root, 'api'), log: { error() {} }, ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base, root); } finally { await new Promise((r) => server.close(r)); fs.rmSync(root, { recursive: true, force: true }); }
}

test('server: static files, rewrites, traversal, health, api adapter', async () => {
  await withApp({ env: {} }, async (base) => {
    assert.equal((await fetch(`${base}/healthz`)).status, 200);
    assert.equal(await (await fetch(`${base}/`)).text(), '<h1>home</h1>');
    assert.equal(await (await fetch(`${base}/join`)).text(), '<h1>join</h1>');
    assert.equal((await fetch(`${base}/missing.js`)).status, 404);
    for (const p of ['/..%2Fsecret.txt', '/%2e%2e/secret.txt', '/..%2f..%2fetc/passwd']) assert.equal((await fetch(`${base}${p}`)).status, 404, p);
    assert.equal((await fetch(`${base}/%00`)).status, 400);
    const j = await (await fetch(`${base}/api/echo?a=1&a=2&b=3`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '6.6.6.6, 1.2.3.4' }, body: '{"x":[1]}' })).json();
    assert.deepEqual(j, { method: 'POST', query: { a: ['1', '2'], b: '3' }, body: { x: [1] }, ip: '1.2.3.4', auth: null });
    assert.equal((await fetch(`${base}/api/echo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })).status, 400);
    const raw = await (await fetch(`${base}/api/raw`, { method: 'POST', body: 'sig-me' })).json();
    assert.deepEqual(raw, { raw: 'sig-me', parsed: true });
    assert.deepEqual(await (await fetch(`${base}/api/build-info?x=1`)).json(), { url: '/api/db-health?probe=build-info&x=1', probe: 'build-info' }, 'rewritten probes reach the handler with their query');
    assert.equal((await fetch(`${base}/api/nope`)).status, 404);
    assert.equal((await fetch(`${base}/api/..%2fserver`)).status, 404);
    const boom = await fetch(`${base}/api/boom`);
    assert.equal(boom.status, 500); assert.ok(!(await boom.text()).includes('secret detail'));
    const big = await fetch(`${base}/api/echo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(1024 * 1024 + 10) });
    assert.equal(big.status, 413);
  });
});

test('server: SITE_PASSWORD gate lets health and the scheduled bearer through only', async () => {
  const env = { SITE_PASSWORD: 'open sesame', CRON_SECRET: 'c'.repeat(40) };
  await withApp({ env }, async (base) => {
    assert.equal((await fetch(`${base}/`)).status, 401);
    assert.equal((await fetch(`${base}/api/echo`)).status, 401);
    assert.equal((await fetch(`${base}/healthz`)).status, 200);
    assert.equal((await fetch(`${base}/api/echo`, { headers: { authorization: 'Bearer wrong' } })).status, 401);
    assert.equal((await fetch(`${base}/api/echo`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } })).status, 200);
    assert.equal((await fetch(`${base}/`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } })).status, 401, 'the bearer opens /api only');
    const bad = await fetch(`${base}/_site-gate`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=nope' });
    assert.equal(bad.status, 401);
    const ok = await fetch(`${base}/_site-gate`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=open+sesame' });
    assert.equal(ok.status, 303);
    const cookie = ok.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(`${base}/`, { headers: { cookie } })).status, 200);
    assert.equal((await fetch(`${base}/`, { headers: { cookie: `wfc_site=${'0'.repeat(64)}` } })).status, 401);
  });
});

test('routes that relied on platform authentication are closed in preview without the site gate', async () => {
  const files = (root) => { fs.writeFileSync(path.join(root, 'api', 'preview-session.js'), `export default async function h(req,res){res.status(200).json({ok:true});}`); };
  const root0 = fs.mkdtempSync(path.join(os.tmpdir(), 'ps-'));
  fs.mkdirSync(path.join(root0, 'api')); fs.mkdirSync(path.join(root0, 'public')); files(root0);
  const run = async (env, expected) => {
    const server = createApp({ env, publicDir: path.join(root0, 'public'), apiDir: path.join(root0, 'api'), log: { error() {} } });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try { assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/preview-session`, { headers: { cookie: '' } })).status, expected, JSON.stringify(env)); }
    finally { await new Promise((r) => server.close(r)); }
  };
  await run({ VERCEL_ENV: 'preview' }, 503);
  await run({ VERCEL_ENV: 'development' }, 503);
  await run({ VERCEL_ENV: 'preview', SITE_PASSWORD: 'pw' }, 401); // behind the gate instead
  await run({ VERCEL_ENV: 'production' }, 200); // the handler's own production rules apply
  fs.rmSync(root0, { recursive: true, force: true });
});

test('scheduler calls each due path once per minute with the bearer; off without a secret or when disabled', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push([url, init.headers.authorization]); return { status: 200 }; };
  let t = new Date('2026-12-26T04:00:10Z');
  const timers = [];
  const realSet = globalThis.setInterval; globalThis.setInterval = (fn) => { timers.push(fn); return { unref() {} }; };
  try {
    const log = { info() {}, warn() {}, error() {} };
    const stop = startScheduler({ env: { CRON_SECRET: 's'.repeat(40) }, port: 1234, log, now: () => t, fetchImpl });
    await timers[0](); await timers[0]();
    assert.deepEqual(calls, [['http://127.0.0.1:1234/api/offer-intent-purge', `Bearer ${'s'.repeat(40)}`]]);
    t = new Date('2026-12-26T06:00:00Z'); await timers[0]();
    assert.equal(calls.at(-1)[0], 'http://127.0.0.1:1234/api/membership-renewal-cron');
    stop();
    const before = timers.length;
    startScheduler({ env: {}, port: 1, log });
    startScheduler({ env: { CRON_SECRET: 'x', CRON_ENABLED: 'false' }, port: 1, log });
    assert.equal(timers.length, before);
  } finally { globalThis.setInterval = realSet; }
});
