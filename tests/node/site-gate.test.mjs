import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../../server/app.mjs';
import { createApiCapabilityRegistry } from '../../lib/api-capability-registry.js';
import settings from '../../api/system-service-settings.js';
import { credentialFingerprint } from '../../lib/external-service-runtime.js';

const root = mkdtempSync(path.join(tmpdir(), 'wfc-gate-'));
const apiDir = path.join(root, 'api'), publicDir = path.join(root, 'public');
mkdirSync(apiDir); mkdirSync(publicDir);
writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
writeFileSync(path.join(publicDir, 'join.html'), 'JOINPAGE');
writeFileSync(path.join(apiDir, 'echo.js'), 'export default (req,res)=>res.status(200).json({auth:req.headers.authorization??null});');
writeFileSync(path.join(apiDir, 'membership-renewal-cron.js'), 'export default (req,res)=>res.status(200).json({ran:true});');
const preview = { APP_ENV: 'preview', SITE_PASSWORD: 'correct horse' };
const capabilityRegistry = createApiCapabilityRegistry({
  version: 1, defaultDisposition: 'deny', mountDispatcher: 'worker-app/mount.mjs',
  defaults: {
    environments: ['preview', 'production'], scope: 'synthetic fixture', activation: 'preserve-existing-handler-controls',
    owner: 'test', policy: 'test handler', consumer: 'test', effects: 'test', requirement: 'test',
  },
  handlers: [
    { path: '/api/echo', methods: ['GET'], source: 'api/echo.js' },
    { path: '/api/membership-renewal-cron', methods: ['GET'], source: 'api/membership-renewal-cron.js', kind: 'job' },
  ],
  aliases: [], redirects: [], mounts: [], patterns: [],
});

async function withServer(env, run) {
  const server = createApp({ env, apiDir, publicDir, rewrites: [], capabilityRegistry });
  await new Promise((r) => server.listen(0, r));
  const call = (url, { method = 'GET', body, headers = {} } = {}) => new Promise((resolve, reject) => {
    const q = http.request({ port: server.address().port, path: url, method, headers }, (res) => {
      let text = ''; res.on('data', (d) => { text += d; }); res.on('end', () => resolve({ status: res.statusCode, text, headers: res.headers }));
    });
    q.on('error', reject); q.end(body);
  });
  try { await run(call); } finally { server.close(); }
}
const login = (call, password) => call('/_site-gate', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ password }).toString() });

test('the test site refuses pages and API calls without the cookie', async () => {
  await withServer(preview, async (call) => {
    for (const url of ['/join.html', '/api/echo']) {
      const r = await call(url, { headers: { authorization: 'Bearer correct horse', cookie: 'wfc_site_gate=nonsense' } });
      assert.equal(r.status, 401, url); assert.doesNotMatch(r.text, /JOINPAGE/);
    }
  });
});
test('the right password sets a protected cookie and leaves Bearer tokens alone', async () => {
  await withServer(preview, async (call) => {
    assert.equal((await login(call, 'wrong')).status, 401);
    const ok = await login(call, 'correct horse');
    assert.equal(ok.status, 303);
    const cookie = ok.headers['set-cookie'][0];
    assert.match(cookie, /^wfc_site_gate=/); for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(cookie.includes(flag), flag);
    const headers = { cookie: `other=1; ${cookie.split(';')[0]}`, authorization: 'Bearer x' };
    assert.equal(JSON.parse((await call('/api/echo', { headers })).text).auth, 'Bearer x');
    assert.equal((await call('/join.html', { headers })).text, 'JOINPAGE');
  });
});
test('a test site with no password refuses everything', async () => {
  await withServer({ APP_ENV: 'preview' }, async (call) => {
    assert.equal((await call('/join.html')).status, 503);
    assert.equal((await login(call, '')).status, 503);
  });
});
test('a missing or mistyped APP_ENV does not open the pages', async () => {
  await withServer({ APP_ENV: 'Preview' }, async (call) => {
    assert.equal((await call('/join.html')).status, 503);
  });
});
test('only the renewal job skips the password, and the live site has none', async () => {
  await withServer(preview, async (call) => {
    assert.equal((await call('/api/membership-renewal-cron')).status, 200);
  });
  await withServer({ APP_ENV: 'production' }, async (call) => {
    assert.equal((await call('/join.html')).text, 'JOINPAGE');
  });
});

async function save(env, row) {
  const writes = [], out = {};
  const sql = async (strings) => { const q = strings.join('?'); if (q.includes('INSERT')) writes.push(q); return row && q.includes('SELECT service_id') ? [row] : []; };
  const res = { setHeader() {}, status(c) { out.status = c; return this; }, json(v) { out.body = v; return this; } };
  await settings({ method: 'POST', headers: {}, body: { service: 'sms', provider: 'TWILIO', action: 'SAVE', credentials: { accountSid: 'sid', authToken: 'token', fromNumber: '+12025550123' } } }, res, { actor: { isSystemOwner: true, subjectId: 's' }, sql, env, secretWriter: async () => { throw new Error('must not write'); } });
  return { ...out, writes };
}
test('the settings page cannot save secrets', async () => {
  const r = await save({});
  assert.equal(r.status, 409); assert.equal(r.body.error, 'SECRETS_MANAGED_IN_RAILWAY'); assert.equal(r.writes.length, 0);
});
test('values already set in Railway can still be registered for testing and activation', async () => {
  const env = { TWILIO_ACCOUNT_SID: 'sid', TWILIO_AUTH_TOKEN: 'token', TWILIO_FROM_NUMBER: '+12025550123' };
  const r = await save(env);
  assert.equal(r.status, 200); assert.equal(r.body.state, 'CONFIGURED_PENDING_DEPLOYMENT'); assert.ok(r.writes.length >= 1);
});
test('registering unchanged values leaves an active provider active', async () => {
  const env = { TWILIO_ACCOUNT_SID: 'sid', TWILIO_AUTH_TOKEN: 'token', TWILIO_FROM_NUMBER: '+12025550123' };
  const credentials = { accountSid: 'sid', authToken: 'token', fromNumber: '+12025550123' };
  const row = { provider: 'TWILIO', state: 'ACTIVE', last_test_state: 'PASSED', credential_fingerprint: credentialFingerprint('TWILIO', credentials) };
  const r = await save(env, row);
  assert.equal(r.status, 200); assert.equal(r.body.state, 'ACTIVE'); assert.equal(r.writes.length, 0);
});
