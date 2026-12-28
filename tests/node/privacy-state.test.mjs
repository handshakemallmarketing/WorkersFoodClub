import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The paragraph is computed from the deployment's own configuration when the application starts, so each case renders in a fresh process.
const harness = fileURLToPath(new URL('./club-harness.mjs', import.meta.url));
const render = (envSet = {}) => {
  const env = { ...process.env }; for (const k of ['PRIVACY_STATE', 'RAILWAY_ENVIRONMENT_ID', 'TURNSTILE_SITEKEY']) delete env[k]; Object.assign(env, envSet);
  const code = `import { startHarness } from ${JSON.stringify(harness)}; const h = await startHarness(); const r = await h.send('/privacy'); process.stdout.write(String(r.status) + '\\n' + (await r.text()).replace(/^[\\s\\S]*?<h3>Services we use<\\/h3>/, '').replace(/<h3>Cookies[\\s\\S]*$/, '')); await h.close();`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr.slice(-400)); const [status, ...rest] = r.stdout.split('\n'); assert.equal(status, '200'); return rest.join('\n');
};

test('a Railway test deployment says its code and database run on Railway, never on Cloudflare, before any cutover', () => {
  const t = render({ RAILWAY_ENVIRONMENT_ID: 'ba7d32c1-test', TURNSTILE_SITEKEY: 'k' });
  assert.match(t, /run on Railway, which hosts the code and stores our data/); assert.doesNotMatch(t, /runs on Cloudflare|Cloudflare, which hosts|database on Cloudflare|stores our database/);
  assert.match(t, /Cloudflare Turnstile runs the spam check/); assert.doesNotMatch(t, /domain name service|sends our emails/, 'no cutover claim before cutover');
  assert.match(t, /Railway and Cloudflare may process data outside Ghana/);
});

test('without Turnstile or cutover the paragraph names only Railway', () => {
  const t = render({ RAILWAY_ENVIRONMENT_ID: 'x' }); assert.doesNotMatch(t, /Cloudflare/); assert.match(t, /Railway may process data outside Ghana/);
});

test('the cutover switch (exactly "cutover") adds the Cloudflare services that only exist after the domain moves', () => {
  const t = render({ RAILWAY_ENVIRONMENT_ID: 'x', PRIVACY_STATE: 'cutover' });
  assert.match(t, /run on Railway/); assert.match(t, /Cloudflare provides our domain name service and traffic protection and sends our emails/); assert.match(t, /Turnstile/);
  assert.doesNotMatch(render({ RAILWAY_ENVIRONMENT_ID: 'x', PRIVACY_STATE: 'yes' }), /domain name service/);
});

test('outside Railway the page makes no hosting claim it cannot support', () => {
  const t = render({}); assert.match(t, /run on the server that operates this deployment/); assert.doesNotMatch(t, /Railway|Cloudflare/);
});
