import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../server/app.mjs';

// WFC-MA-001 / #203-R1 residual evidence. These tests exercise the real
// capability registry (config/api-capabilities.json via server/app.mjs) with
// isolated synthetic handlers standing in for non-financial routes, so no
// production handler, database, or credential is touched. They cover cases
// the #216 registry suite did not: path-normalization variants of a real
// employee route, alias probe collisions, mounted-pattern boundaries, and
// invalid-environment denial before handler import.

function fixtureApi() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'wfc-203-r1-'));
  const apiDir = path.join(root, 'api');
  const publicDir = path.join(root, 'public');
  mkdirSync(apiDir);
  mkdirSync(publicDir);
  writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
  // Synthetic stand-in for the registered GET/POST /api/workforce-teams
  // handler: employee-only, counts reads/writes so denials can assert
  // absence of effects, not just status codes.
  writeFileSync(path.join(apiDir, 'workforce-teams.js'), `export default (req, res) => {
    globalThis.__r203Calls++;
    if (req.headers.authorization !== 'employee') {
      return res.status(403).json({ error: 'EMPLOYEE_REQUIRED' });
    }
    if (req.method === 'GET') globalThis.__r203Reads++;
    if (req.method === 'POST') globalThis.__r203Writes++;
    return res.status(200).json({ ok: true, method: req.method });
  };`);
  writeFileSync(path.join(apiDir, 'db-health.js'), `export default (req, res) => {
    globalThis.__r203ProbeCalls++;
    return res.status(200).json({ probe: req.query.probe ?? null });
  };`);
  return { apiDir, publicDir };
}

async function withServer(options, run) {
  const server = createApp(options);
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;
  // Raw http.request so the client does not normalize the path before the
  // server sees it (fetch/URL would collapse dot segments and slashes).
  const request = (rawPath, { method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method, headers }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    req.end();
  });
  try {
    await run(request);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

function resetCounters() {
  globalThis.__r203Calls = 0;
  globalThis.__r203Reads = 0;
  globalThis.__r203Writes = 0;
  globalThis.__r203ProbeCalls = 0;
}

test('real employee route: normalization variants cannot borrow the registration', async () => {
  const { apiDir, publicDir } = fixtureApi();
  resetCounters();
  await withServer(
    { env: { APP_ENV: 'production' }, apiDir, publicDir, rewrites: [] },
    async request => {
      const employee = { authorization: 'employee' };
      // Positive controls: canonical path, authorized read and write.
      assert.equal((await request('/api/workforce-teams', { headers: employee })).status, 200);
      assert.equal((await request('/api/workforce-teams', { method: 'POST', headers: employee })).status, 200);
      assert.equal(globalThis.__r203Reads, 1);
      assert.equal(globalThis.__r203Writes, 1);

      // Wrong actor on the canonical path is denied by the handler check the
      // registry preserves, with no read/write effect.
      assert.equal((await request('/api/workforce-teams')).status, 403);
      assert.equal((await request('/api/workforce-teams', { method: 'POST' })).status, 403);
      assert.equal(globalThis.__r203Reads, 1);
      assert.equal(globalThis.__r203Writes, 1);

      // Case, trailing-slash, encoded-hyphen and suffix variants are not the
      // registered path: default deny before the handler is invoked, even
      // for an otherwise-authorized employee.
      const callsBefore = globalThis.__r203Calls;
      for (const variant of [
        '/api/Workforce-Teams',
        '/api/workforce-teams/',
        '/api/workforce%2dteams',
        '/api/workforce-teams.json',
        '/api/workforce-teams/extra',
      ]) {
        assert.equal((await request(variant, { headers: employee })).status, 404, variant);
        assert.equal(
          (await request(variant, { method: 'POST', headers: employee })).status, 404, variant,
        );
      }
      assert.equal(globalThis.__r203Calls, callsBefore);
      assert.equal(globalThis.__r203Writes, 1);

      // Leading-slash collapse and dot-segment normalization land on the
      // canonical registered path, so they gain no authority: the employee
      // check still applies and a wrong actor is still denied.
      assert.equal((await request('//api/workforce-teams')).status, 403);
      assert.equal((await request('/api/../api/workforce-teams')).status, 403);
      assert.equal(globalThis.__r203Reads, 1);
      assert.equal((await request('//api/workforce-teams', { headers: employee })).status, 200);
      assert.equal(globalThis.__r203Reads, 2);

      // Unregistered methods on a GET/POST route fail closed with an Allow
      // header naming only the registered methods; handler never runs.
      const callsBeforeMethods = globalThis.__r203Calls;
      for (const method of ['HEAD', 'OPTIONS', 'PUT', 'PATCH', 'DELETE']) {
        const res = await request('/api/workforce-teams', { method, headers: employee });
        assert.equal(res.status, 405, method);
        assert.equal(res.headers.allow, 'GET, POST', method);
      }
      assert.equal(globalThis.__r203Calls, callsBeforeMethods);
      assert.equal(globalThis.__r203Writes, 1);
    },
  );
});

test('alias probe collision cannot substitute another probe identity', async () => {
  const { apiDir, publicDir } = fixtureApi();
  resetCounters();
  await withServer(
    {
      env: { APP_ENV: 'production' }, apiDir, publicDir,
      rewrites: [{ source: '/api/build-info', destination: '/api/db-health?probe=build-info' }],
    },
    async request => {
      const plain = await request('/api/build-info');
      assert.equal(plain.status, 200);
      assert.equal(JSON.parse(plain.body).probe, 'build-info');

      // A caller-supplied probe value is overwritten by the registered
      // alias destination, so the alias cannot be used to reach a different
      // probe's behavior.
      const collision = await request('/api/build-info?probe=identity-readiness');
      assert.equal(collision.status, 200);
      assert.equal(JSON.parse(collision.body).probe, 'build-info');

      // Method and path variants of the alias fail closed without invoking
      // the target handler.
      const callsBefore = globalThis.__r203ProbeCalls;
      assert.equal((await request('/api/build-info', { method: 'POST' })).status, 405);
      assert.equal((await request('/api/build-info/')).status, 404);
      assert.equal((await request('/api/Build-Info')).status, 404);
      assert.equal(globalThis.__r203ProbeCalls, callsBefore);
    },
  );
});

test('mounted pattern boundaries fail closed and keep actor checks', async () => {
  const { apiDir, publicDir } = fixtureApi();
  let mountedEffects = 0;
  const extension = {
    capabilitySource: 'worker-app/mount.mjs',
    matches: pathname =>
      /^\/img\/[0-9]+$/.test(pathname) ||
      /^\/admin\/members\/[0-9]+\/logins$/.test(pathname) ||
      pathname.startsWith('/img/') ||
      pathname.startsWith('/admin/members/'),
    handle: async (req, res) => {
      if (req.url.startsWith('/admin/') && req.headers.authorization !== 'employee') {
        return res.status(403).json({ error: 'EMPLOYEE_REQUIRED' });
      }
      mountedEffects++;
      return res.status(200).json({ ok: true });
    },
  };
  await withServer(
    { env: { APP_ENV: 'production' }, apiDir, publicDir, rewrites: [], extension },
    async request => {
      const employee = { authorization: 'employee' };
      // Positive controls on the real registered patterns.
      assert.equal((await request('/img/42')).status, 200);
      assert.equal((await request('/img/42', { method: 'HEAD' })).status, 200);
      assert.equal((await request('/admin/members/42/logins', { headers: employee })).status, 200);
      assert.equal(mountedEffects, 3);

      // Actor check preserved on the admin pattern.
      assert.equal((await request('/admin/members/42/logins')).status, 403);
      assert.equal(mountedEffects, 3);

      // Write methods on read patterns are denied before the mount runs.
      for (const method of ['POST', 'PUT', 'DELETE']) {
        assert.equal((await request('/img/42', { method })).status, 405, method);
        assert.equal(
          (await request('/admin/members/42/logins', { method, headers: employee })).status,
          405, method,
        );
      }
      assert.equal(mountedEffects, 3);

      // Malformed, suffixed, encoded and near-miss pattern paths do not
      // match the bounded registration.
      for (const variant of [
        '/img/42.json',
        '/img/42/',
        '/img/%34%32',
        '/img/-1',
        '/img/4a2',
        '/admin/members/42/logins/',
        '/admin/members/42/login',
        '/admin/members/%34%32/logins',
      ]) {
        assert.equal((await request(variant, { headers: employee })).status, 404, variant);
      }
      assert.equal(mountedEffects, 3);
    },
  );
});

test('invalid or missing environment denies API dispatch before handler import', async () => {
  const { apiDir, publicDir } = fixtureApi();
  for (const env of [{}, { APP_ENV: 'staging' }, { APP_ENV: 'PRODUCTION' }]) {
    resetCounters();
    await withServer(
      { env, apiDir, publicDir, rewrites: [] },
      async request => {
        const res = await request('/api/workforce-teams', {
          headers: { authorization: 'employee' },
        });
        assert.equal(res.status, 503, JSON.stringify(env));
        assert.equal(globalThis.__r203Calls, 0, JSON.stringify(env));
        assert.equal(globalThis.__r203Reads, 0, JSON.stringify(env));
      },
    );
  }
});
