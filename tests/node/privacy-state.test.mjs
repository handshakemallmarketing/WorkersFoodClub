import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The paragraph is computed from the deployment's own configuration when the application starts, so each case renders in a fresh process.
const harness = fileURLToPath(new URL('./club-harness.mjs', import.meta.url));
const render = (envSet = {}, full = false) => {
  const env = { ...process.env }; for (const k of ['PRIVACY_STATE', 'RAILWAY_ENVIRONMENT_ID', 'TURNSTILE_SITEKEY', 'S3_BUCKET', 'S3_ENDPOINT', 'SITE_PASSWORD']) delete env[k]; Object.assign(env, envSet);
  const code = `import { startHarness } from ${JSON.stringify(harness)}; const h = await startHarness(); const r = await h.send('/privacy'); process.stdout.write(String(r.status) + '\\n' + (${full} ? await r.text() : (await r.text()).replace(/^[\\s\\S]*?<h3>Services we use<\\/h3>/, '').replace(/<h3>Cookies[\\s\\S]*$/, ''))); await h.close();`;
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

// ---- the rest of the page, reconciled with what the code does (review of PR 186)
test('item photos: said from the deployment\'s own storage configuration, never assumed', () => {
  assert.match(render({ RAILWAY_ENVIRONMENT_ID: 'x' }), /stores no item photos \(no image storage is configured\)/); assert.doesNotMatch(render({ RAILWAY_ENVIRONMENT_ID: 'x' }), /Item photos are stored|and item photos/);
  const r2 = render({ RAILWAY_ENVIRONMENT_ID: 'x', S3_BUCKET: 'b', S3_ENDPOINT: 'https://acct.r2.cloudflarestorage.com' });
  assert.match(r2, /Item photos are stored in Cloudflare R2 object storage/); assert.match(r2, /Railway and Cloudflare may process data outside Ghana/, 'R2 makes Cloudflare a provider of this deployment');
  const rw = render({ RAILWAY_ENVIRONMENT_ID: 'x', S3_BUCKET: 'b', S3_ENDPOINT: 'https://storage.railway.app' }); assert.match(rw, /Item photos are stored in a Railway storage bucket/); assert.doesNotMatch(rw, /Cloudflare/);
  assert.match(render({ S3_BUCKET: 'b', S3_ENDPOINT: 'https://objects.example.test' }), /Item photos are stored in an S3-compatible object storage bucket/, 'an unrecognised endpoint names no provider');
  assert.match(render({ S3_BUCKET: 'b' }), /S3-compatible object storage bucket/, 'a bucket without a parseable endpoint still names no provider');
});

test('cookies: every cookie the deployment sets is listed, and the shared test password cookie only on a test copy', () => {
  const base = render({ RAILWAY_ENVIRONMENT_ID: 'x' }, true);
  assert.doesNotMatch(base, /only two cookies/); for (const c of ['session', 'vid', 'emp_session']) assert.match(base, new RegExp(`<code>${c}</code>`));
  assert.match(base, /separate cookie that members and visitors never receive/); assert.doesNotMatch(base, /wfc_site_gate/, 'no test-gate cookie without a shared password');
  assert.match(render({ RAILWAY_ENVIRONMENT_ID: 'x', SITE_PASSWORD: 'p' }, true), /<code>wfc_site_gate<\/code>, which remembers the shared password for the test site/);
  assert.match(base, /We do not use advertising or analytics cookies/);
});

test('audit attribution is the employee identifier, not an email address; retention says when the cleanup actually runs', () => {
  const t = render({ RAILWAY_ENVIRONMENT_ID: 'x' }, true);
  assert.match(t, /audit log with the administrator.s employee identifier, not their email address/); assert.doesNotMatch(t, /audit log with the administrator.s email address/);
  assert.match(t, /Entries older than one year are deleted when the next administrator action is recorded/); assert.doesNotMatch(t, /those entries are deleted after one year/);
  assert.match(t, /Sign-in records older than 90 days are deleted the next time anyone signs in successfully, or with your account/);
  assert.match(t, /Last updated 28 December 2026/);
});

test('the wording matches the code: audit rows carry the employee id, and the cleanups the page describes exist', async () => {
  const { readFileSync } = await import('node:fs'); const w = readFileSync(new URL('../../worker-app/worker.mjs', import.meta.url), 'utf8'); const emp = readFileSync(new URL('../../worker-app/employee-access.mjs', import.meta.url), 'utf8');
  assert.match(emp, /email: 'employee:' \+ c\.a/, 'the actor recorded is employee:<id>'); assert.doesNotMatch(emp, /is_admin: 1, employee: true, actor: c\.a, email/);
  assert.match(w, /DELETE FROM audit_log WHERE at < datetime\('now','-365 days'\)/); assert.match(w, /DELETE FROM login_events WHERE at < datetime\('now','-90 days'\)/);
  assert.match(w, /Max-Age=31536000/, 'the vid cookie lives one year');
});
