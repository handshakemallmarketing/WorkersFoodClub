import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { appEnvironment } from '../../lib/app-environment.js';
import { requireProductionApplicationAccess } from '../../lib/production-access-policy.js';

test('only the exact values production and preview are recognised', () => {
  for (const v of [undefined, '', 'Production', 'preview ', 'development']) assert.equal(appEnvironment({ APP_ENV: v }), null);
  assert.equal(appEnvironment({ APP_ENV: 'production' }), 'production');
  assert.equal(appEnvironment({ APP_ENV: 'preview' }), 'preview');
});

test('live access requires the approved commit to match the Railway commit', () => {
  const live = { APP_ENV: 'production', PRODUCTION_APPLICATION_ACCESS_ENABLED: 'true' };
  const sha = 'a'.repeat(40);
  assert.equal(requireProductionApplicationAccess(live).ok, false);
  assert.equal(requireProductionApplicationAccess({ ...live, PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA: sha, RAILWAY_GIT_COMMIT_SHA: 'b'.repeat(40) }).ok, false);
  assert.equal(requireProductionApplicationAccess({ ...live, PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA: sha, RAILWAY_GIT_COMMIT_SHA: sha }).ok, true);
  assert.equal(requireProductionApplicationAccess({ PRODUCTION_APPLICATION_ACCESS_ENABLED: 'true' }).error, 'APP_ENV_INVALID');
});

test('no VERCEL_ENV remains in api or lib', () => {
  for (const dir of ['api', 'lib']) for (const f of readdirSync(dir)) assert.doesNotMatch(readFileSync(`${dir}/${f}`, 'utf8'), /VERCEL_ENV/, `${dir}/${f}`);
});

test('money test tools refuse on the live setting and sign-in refuses with no setting', async () => {
  const out = () => { const r = { status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; }, setHeader() {} }; return r; };
  const before = process.env.APP_ENV;
  try {
    process.env.APP_ENV = 'production';
    for (const name of ['commit-sandbox', 'pay-sandbox']) {
      const handler = (await import(`../../api/${name}.js`)).default, res = out();
      await handler({ method: 'POST', headers: {}, body: {} }, res);
      assert.equal(res.code, 403, name);
    }
    delete process.env.APP_ENV;
    const { requireApplicationAuth } = await import('../../lib/application-auth.js');
    const res = out();
    assert.equal(await requireApplicationAuth({ headers: {} }, res, 'member:orders.read', 'preview:member:001', { env: {} }), null);
    assert.equal(res.code, 403);
  } finally {
    if (before === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = before;
  }
});
