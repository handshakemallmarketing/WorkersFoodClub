// Rehearsal of the hosted certification orchestrator against a LOCAL scratch server and database. This is not hosted evidence: it proves the
// orchestrator's own guarantees (isolation proof fails closed, only labelled synthetic rows, secrets never in argv or output, cleanup).
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import pg from 'pg';
import { startHarness, ORIGIN } from './club-harness.mjs';
import { certify, runChild, TEST_PROJECT_ID, TEST_ENVIRONMENT_ID, LIVE_ENVIRONMENT_ID } from '../../scripts/certify-hosted.mjs';

const SECRET = 'p'.repeat(40), SHA = 'a'.repeat(40), APP = 'https://rehearsal.test';
let h; let dbUrl; let rootDb;
before(async () => {
  Object.assign(process.env, { PREVIEW_API_AUTH_SECRET: SECRET, RAILWAY_PROJECT_ID: TEST_PROJECT_ID, RAILWAY_ENVIRONMENT_ID: TEST_ENVIRONMENT_ID, RAILWAY_SERVICE_ID: 'svc', RAILWAY_GIT_COMMIT_SHA: SHA });
  h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' }); dbUrl = h.db.options.connectionString; rootDb = process.env.DATABASE_URL; process.env.DATABASE_URL = dbUrl;   // the API handlers read process.env: point them at the scratch database, like the hosted service's own variable
});
after(async () => { process.env.DATABASE_URL = rootDb; await h?.close(); for (const k of ['PREVIEW_API_AUTH_SECRET', 'RAILWAY_PROJECT_ID', 'RAILWAY_ENVIRONMENT_ID', 'RAILWAY_SERVICE_ID', 'RAILWAY_GIT_COMMIT_SHA']) delete process.env[k]; });

const toLocal = (url, init) => fetch(String(url).replace(APP, h.base), init);   // https://rehearsal.test -> the local scratch server
const baseEnv = (extra = {}) => ({ APP_URL: APP, EXPECTED_COMMIT_SHA: SHA, SITE_PASSWORD: 'rehearsal-pw', DATABASE_URL: dbUrl, PREVIEW_API_AUTH_SECRET: SECRET, RAILWAY_PROJECT_ID: TEST_PROJECT_ID, RAILWAY_ENVIRONMENT_ID: TEST_ENVIRONMENT_ID, ...extra });
const count = async (sql) => (await h.db.query(sql)).rows[0].n;

/** Stand-in for the browser suite: drives the real endpoints of the local server the way the hosted journeys do. */
const fakeRun = (calls) => async ({ script, env, label }) => {
  calls.push({ label, script, envKeys: Object.keys(env) });
  if (label === 'release-verifier') return { label, exitCode: 0, output: ['rehearsal'] };
  const fx = JSON.parse(env.CROSSWALK_FIXTURES); const V = fx.valid;
  const ent = await h.send('/api/club-employee-session', { method: 'POST', headers: { authorization: 'Bearer ' + env.SUPPORT_TEST_TOKEN } }); assert.equal(ent.status, 200);
  const cookie = h.cookieOf(ent); const post = (f) => h.send('/api/crosswalk/confirm', { method: 'POST', cookie, body: JSON.stringify({ account_id: f.account_id, membership_id: f.membership_id, version: f.version }) });
  assert.equal((await post(V)).status, 200); assert.equal((await post(V)).status, 200); assert.equal((await post(fx.ui)).status, 200);   // the real suite confirms `ui` by clicking the review button
  for (const k of ['quarantined', 'unverified', 'ineligible', 'conflict']) assert.equal((await post(fx[k])).status, 409, k);
  return { label, exitCode: 0, output: ['rehearsal'] };
};

test('a full run seeds only labelled synthetic rows, the effects verify, cleanup leaves nothing and touches nothing else', async () => {
  await h.membership(500, { email: 'real-looking@example.test' }); const before = [await count('SELECT count(*)::int n FROM application_membership'), await count('SELECT count(*)::int n FROM club.users')];
  const calls = []; const report = await certify({ env: baseEnv(), fetchImpl: toLocal, run: fakeRun(calls) });
  assert.match(report.verdict, /^HOSTED VERIFIED/, JSON.stringify(report.error || report.database?.filter((c) => !c.pass)));
  assert.ok(report.isolation.checks.every((c) => c.pass)); assert.equal(report.execution.location, 'local-process-with-railway-variables-injected');
  assert.equal(report.cleanup.remaining, 0); assert.equal(report.cleanup.nonSyntheticRowsUnchanged, true);
  assert.deepEqual([await count('SELECT count(*)::int n FROM application_membership'), await count('SELECT count(*)::int n FROM club.users')], before, 'nothing but the synthetic rows was touched, and those are gone');
  assert.equal(await count(`SELECT count(*)::int n FROM member_session WHERE session_id LIKE 'member-session:%' AND membership_id LIKE 'synthetic-%'`), 0);
  const json = JSON.stringify(report); assert.ok(!json.includes('rehearsal-pw') && !json.includes(SECRET) && !json.includes(dbUrl) && !/wfc_[A-Za-z0-9_-]{20,}/.test(json), 'the report carries no secret');
  assert.deepEqual(calls.map((c) => c.label), ['release-verifier', 'remote-browser']);
});

test('isolation fails closed: wrong project, Live environment, wrong commit, a different database, wrong password, production host', async () => {
  const before = await count('SELECT count(*)::int n FROM club.users');
  const blocked = async (env, fetchImpl = toLocal) => { const r = await certify({ env, fetchImpl, run: async () => { throw new Error('must not run'); } }); assert.match(r.verdict, /^BLOCKED/, r.verdict); assert.equal(r.seeded, null, 'nothing is seeded'); return r; };
  process.env.RAILWAY_PROJECT_ID = 'other-project'; await blocked(baseEnv({ RAILWAY_PROJECT_ID: TEST_PROJECT_ID })); process.env.RAILWAY_PROJECT_ID = TEST_PROJECT_ID;   // hosted reports another project
  await blocked(baseEnv({ EXPECTED_RAILWAY_ENVIRONMENT_ID: LIVE_ENVIRONMENT_ID, RAILWAY_ENVIRONMENT_ID: LIVE_ENVIRONMENT_ID }));
  await blocked(baseEnv({ EXPECTED_COMMIT_SHA: 'b'.repeat(40) }));
  const admin = new pg.Pool({ connectionString: dbUrl, max: 1 }); const other = 'cert_other_' + Date.now(); await admin.query(`CREATE DATABASE ${other}`);
  const u = new URL(dbUrl); u.pathname = '/' + other; try { const r = await blocked(baseEnv({ DATABASE_URL: u.toString() })); assert.match(r.error, /database held here/); } finally { await admin.query(`DROP DATABASE ${other}`); await admin.end(); }
  const r2 = await blocked(baseEnv({ SITE_PASSWORD: 'wrong-password' })); assert.match(r2.error, /gate/);
  await assert.rejects(certify({ env: baseEnv({ APP_URL: 'https://workersfoodclub.com' }), fetchImpl: toLocal }), /production domain/);
  await assert.rejects(certify({ env: baseEnv({ APP_URL: 'http://rehearsal.test' }), fetchImpl: toLocal }), /https origin/);
  assert.equal(await count('SELECT count(*)::int n FROM club.users'), before, 'a blocked run writes nothing');
});

test('cleanup also runs, and verifies, when a child fails or throws', async () => {
  const r = await certify({ env: baseEnv(), fetchImpl: toLocal, run: async ({ label }) => ({ label, exitCode: label === 'remote-browser' ? 1 : 0, output: ['boom'] }) });
  assert.equal(r.verdict, 'FAILED'); assert.equal(r.cleanup.remaining, 0);
  const r2 = await certify({ env: baseEnv(), fetchImpl: toLocal, run: async () => { throw new Error('child crashed'); } });
  assert.match(r2.verdict, /^FAILED/); assert.equal(r2.cleanup.remaining, 0); assert.equal(await count(`SELECT count(*)::int n FROM club.users WHERE email LIKE 'synthetic-%'`), 0);
});

test('child processes get secrets only through their environment and their output is scrubbed', async () => {
  const { writeFileSync, mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'cert-')); const script = join(dir, 'echo.mjs');
  writeFileSync(script, 'console.log("argv=" + JSON.stringify(process.argv.slice(1)));console.log("token=" + process.env.SECRET_TOKEN);console.error("password " + process.env.SITE_PASSWORD);');
  const r = await runChild({ script, env: { SECRET_TOKEN: 'tok-1234567890', SITE_PASSWORD: 'pw-abcdefgh' }, secrets: ['tok-1234567890', 'pw-abcdefgh'], label: 'x' });
  const out = r.output.join('\n'); assert.ok(!out.includes('tok-1234567890') && !out.includes('pw-abcdefgh')); assert.match(out, /\[redacted\]/);
  assert.ok(!out.split('\n')[0].includes('tok-') && !out.split('\n')[0].includes('pw-'), 'argv holds only the script path');
});
