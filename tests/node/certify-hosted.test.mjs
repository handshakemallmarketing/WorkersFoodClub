// Rehearsal of the hosted certification orchestrator against a LOCAL scratch server and database. This is not hosted evidence: it proves the
// orchestrator's own guarantees (isolation proof fails closed, only labelled synthetic rows, secrets never in argv or output, cleanup).
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import pg from 'pg';
import { startHarness, ORIGIN } from './club-harness.mjs';
import { bridgedAccountCount, certify, runChild, REQUIRED_SUITES, completeness, TEST_PROJECT_ID, TEST_ENVIRONMENT_ID, LIVE_ENVIRONMENT_ID } from '../../scripts/certify-hosted.mjs';

const SECRET = 'p'.repeat(40), SHA = 'a'.repeat(40), APP = 'https://rehearsal.test';
let h; let dbUrl; let rootDb; let LOCAL;   // LOCAL: the only programmatic override the rehearsal needs, the scratch database's host in place of the private Railway host
before(async () => {
  Object.assign(process.env, { PREVIEW_API_AUTH_SECRET: SECRET, RAILWAY_PROJECT_ID: TEST_PROJECT_ID, RAILWAY_ENVIRONMENT_ID: TEST_ENVIRONMENT_ID, RAILWAY_SERVICE_ID: 'svc', RAILWAY_GIT_COMMIT_SHA: SHA });
  h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' }); dbUrl = h.db.options.connectionString; rootDb = process.env.DATABASE_URL; process.env.DATABASE_URL = dbUrl; LOCAL = { databaseHosts: [new URL(dbUrl).hostname] };   // the API handlers read process.env: point them at the scratch database, like the hosted service's own variable
});
after(async () => { process.env.DATABASE_URL = rootDb; await h?.close(); for (const k of ['PREVIEW_API_AUTH_SECRET', 'RAILWAY_PROJECT_ID', 'RAILWAY_ENVIRONMENT_ID', 'RAILWAY_SERVICE_ID', 'RAILWAY_GIT_COMMIT_SHA']) delete process.env[k]; });

const toLocal = (url, init) => fetch(String(url).replace(APP, h.base), init);   // https://rehearsal.test -> the local scratch server
const baseEnv = (extra = {}) => ({ APP_URL: APP, EXPECTED_COMMIT_SHA: SHA, SITE_PASSWORD: 'rehearsal-pw', DATABASE_URL: dbUrl, PREVIEW_API_AUTH_SECRET: SECRET, RAILWAY_PROJECT_ID: TEST_PROJECT_ID, RAILWAY_ENVIRONMENT_ID: TEST_ENVIRONMENT_ID, RAILWAY_GIT_COMMIT_SHA: SHA, ...extra });
const count = async (sql) => (await h.db.query(sql)).rows[0].n;

/** Stand-in for the browser suite: drives the real endpoints of the local server the way the hosted journeys do. */
// the closing line each real suite prints only after its last check; the certifier refuses a suite that exits 0 without it
const DONE = { 'release-verifier': '{"ok":true}', 'remote-browser': '13 remote browser checks passed against https://web-pr185-test.up.railway.app', 'member-session-browser': 'member-session-browser: all 25 checks passed', 'backoffice-browser': 'backoffice-browser (hosted): all 8 checks passed', 'backoffice-stale-responses': 'backoffice-stale-responses (hosted): all 9 checks passed' };
const fakeRun = (calls) => async ({ script, env, label }) => {
  calls.push({ label, script, envKeys: Object.keys(env) });
  if (label === 'release-verifier') return { label, exitCode: 0, output: [DONE[label]] };
  if (label === 'backoffice-browser') {   // the real suite drives Chromium; here the fixtures it is handed are checked: the labelled grantee with exactly one global and one scoped grant
    assert.match(env.SESSION_JOURNEY_LABEL, /^synthetic-[0-9a-f]{10}$/); assert.equal(env.BACKOFFICE_GRANTEE, env.SESSION_JOURNEY_LABEL + '-bo-grantee'); assert.ok(!('DATABASE_URL' in env), 'the page journey needs no database access');
    const g = (await h.db.query(`SELECT target_prefix FROM application_authority_grant WHERE actor_id=$1 ORDER BY grant_id`, [env.BACKOFFICE_GRANTEE])).rows.map((r) => r.target_prefix); assert.deepEqual(g, [null, 'catalog/']);
    return { label, exitCode: 0, output: [DONE[label]] };
  }
  if (label === 'backoffice-stale-responses') {   // controlled-response tests against the hosted UI; here its inputs are checked: the run label, both labelled people, and two scope-limited credentials that are not the same
    assert.match(env.SESSION_JOURNEY_LABEL, /^synthetic-[0-9a-f]{10}$/); assert.equal(env.BACKOFFICE_GRANTEE, env.SESSION_JOURNEY_LABEL + '-bo-grantee'); assert.equal(env.BACKOFFICE_GRANTOR, env.SESSION_JOURNEY_LABEL + '-bo-grantor');
    assert.ok(env.BACKOFFICE_SUPPORT_TOKEN && env.BACKOFFICE_CATALOG_TOKEN && env.BACKOFFICE_SUPPORT_TOKEN !== env.BACKOFFICE_CATALOG_TOKEN); assert.ok(!('DATABASE_URL' in env), 'the page journey needs no database access');
    return { label, exitCode: 0, output: [DONE[label]] };
  }
  if (label === 'member-session-browser') {   // the real suite drives Chromium; here only its inputs are checked: eleven labelled, phone-verifiable synthetic members and the run label
    assert.match(env.SESSION_JOURNEY_LABEL, /^synthetic-[0-9a-f]{10}$/); const fx = JSON.parse(env.SESSION_JOURNEY_FIXTURES); assert.deepEqual(Object.keys(fx).sort(), ['sj1', 'sj10', 'sj11', 'sj2', 'sj3', 'sj4', 'sj5', 'sj6', 'sj7', 'sj8', 'sj9']);
    const rows = (await h.db.query(`SELECT count(*)::int n FROM membership_application WHERE application_id LIKE $1 AND phone IS NOT NULL`, [env.SESSION_JOURNEY_LABEL + '-sj%'])).rows[0].n; assert.equal(rows, 11);
    return { label, exitCode: 0, output: [DONE[label]] };
  }
  const fx = JSON.parse(env.CROSSWALK_FIXTURES); const V = fx.valid;
  const ent = await h.send('/api/club-employee-session', { method: 'POST', headers: { authorization: 'Bearer ' + env.SUPPORT_TEST_TOKEN } }); assert.equal(ent.status, 200);
  const cookie = h.cookieOf(ent); const post = (f) => h.send('/api/crosswalk/confirm', { method: 'POST', cookie, body: JSON.stringify({ account_id: f.account_id, membership_id: f.membership_id, version: f.version }) });
  assert.equal((await post(V)).status, 200); assert.equal((await post(V)).status, 200); assert.equal((await post(fx.ui)).status, 200);   // the real suite confirms `ui` by clicking the review button
  // the real suite also signs in the synthetic members: the bridge opens a member-session-bound club session (not legacy) and creates the canonical member's one account
  for (const t of [env.MEMBER_TEST_TOKEN, env.VALID_MEMBER_TOKEN]) assert.equal((await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + t } })).status, 200);
  for (const k of ['quarantined', 'unverified', 'ineligible', 'conflict']) assert.equal((await post(fx[k])).status, 409, k);
  return { label, exitCode: 0, output: [DONE[label]] };
};

test('a full run seeds only labelled synthetic rows, the effects verify, cleanup leaves nothing and touches nothing else', async () => {
  await h.membership(500, { email: 'real-looking@example.test' }); const before = [await count('SELECT count(*)::int n FROM application_membership'), await count('SELECT count(*)::int n FROM club.users')];
  const calls = []; const report = await certify({ expected: LOCAL, env: baseEnv(), fetchImpl: toLocal, run: fakeRun(calls) });
  assert.match(report.verdict, /^HOSTED VERIFIED/, JSON.stringify(report.error || report.database?.filter((c) => !c.pass)));
  assert.ok(report.isolation.checks.every((c) => c.pass)); assert.equal(report.execution.location, 'local-process-with-railway-variables-injected');
  assert.equal(report.cleanup.remaining, 0); assert.equal(report.cleanup.nonSyntheticRowsUnchanged, true);
  assert.equal(await count(`SELECT count(*)::int n FROM club.audit_log WHERE actor_email LIKE 'employee:synthetic-%'`), 0, 'the confirmation audit rows this run created are removed too');
  assert.ok(report.isolation.checks.some((c) => /observed the lock/.test(c.name)) && report.isolation.hosted.nonceHeld === true, 'the liveness nonce was observed');
  assert.deepEqual([await count('SELECT count(*)::int n FROM application_membership'), await count('SELECT count(*)::int n FROM club.users')], before, 'nothing but the synthetic rows was touched, and those are gone');
  assert.equal(await count(`SELECT count(*)::int n FROM member_session WHERE session_id LIKE 'member-session:%' AND membership_id LIKE 'synthetic-%'`), 0);
  const json = JSON.stringify(report); assert.ok(!json.includes('rehearsal-pw') && !json.includes(SECRET) && !json.includes(dbUrl) && !/wfc_[A-Za-z0-9_-]{20,}/.test(json), 'the report carries no secret');
  assert.deepEqual(calls.map((c) => c.label), ['release-verifier', 'remote-browser', 'member-session-browser', 'backoffice-browser', 'backoffice-stale-responses']);
  assert.ok(report.completeness.length === REQUIRED_SUITES.length && REQUIRED_SUITES.length === 5 && report.completeness.every((c) => c.ok && c.ran), JSON.stringify(report.completeness));
  assert.equal(report.cleanup.remaining, 0, 'the labelled backoffice participants and grants are removed too'); assert.equal(await count(`SELECT count(*)::int n FROM application_authority_grant WHERE grant_id LIKE 'synthetic-%'`), 0);
});

test('isolation fails closed: wrong project, Live environment, wrong commit, a different database, wrong password, production host', async () => {
  const before = await count('SELECT count(*)::int n FROM club.users');
  const blocked = async (env, why, over = {}, fetchImpl = toLocal) => { const r = await certify({ expected: { ...LOCAL, ...over }, env, fetchImpl, run: async () => { throw new Error('must not run'); } }); assert.match(r.verdict, /^BLOCKED/, r.verdict); assert.equal(r.seeded, null, 'nothing is seeded'); assert.match(r.error, why, r.error); return r; };
  process.env.RAILWAY_PROJECT_ID = 'other-project'; await blocked(baseEnv(), /hosted project is the expected project/); process.env.RAILWAY_PROJECT_ID = TEST_PROJECT_ID;   // hosted reports another project
  await blocked(baseEnv({ RAILWAY_ENVIRONMENT_ID: LIVE_ENVIRONMENT_ID }), /not Live/, { environmentId: LIVE_ENVIRONMENT_ID });
  // the runner itself must be the expected commit (a runner redeployed from the branch tip is refused before any write), and an unknown runner commit is refused too
  await blocked(baseEnv({ RAILWAY_GIT_COMMIT_SHA: 'c'.repeat(40) }), /this runner was built from the expected commit/); const unknownRunner = baseEnv(); delete unknownRunner.RAILWAY_GIT_COMMIT_SHA; await blocked(unknownRunner, /this runner was built from the expected commit/, { requireRailwayContext: true });   // hosted (strict) mode refuses a runner whose commit is unknown
  await blocked(baseEnv({ EXPECTED_COMMIT_SHA: 'b'.repeat(40) }), /expected commit/);
  const admin = new pg.Pool({ connectionString: dbUrl, max: 1 }); const other = 'cert_other_' + Date.now(); await admin.query(`CREATE DATABASE ${other}`);
  const u = new URL(dbUrl); u.pathname = '/' + other; try { await blocked(baseEnv({ DATABASE_URL: u.toString() }), /database held here/); } finally { await admin.query(`DROP DATABASE ${other}`); await admin.end(); }
  await blocked(baseEnv({ SITE_PASSWORD: 'wrong-password' }), /gate/);
  await assert.rejects(certify({ expected: LOCAL, env: baseEnv({ APP_URL: 'https://workersfoodclub.com' }), fetchImpl: toLocal }), /production domain/);
  await assert.rejects(certify({ expected: LOCAL, env: baseEnv({ APP_URL: 'http://rehearsal.test' }), fetchImpl: toLocal }), /https origin/);
  assert.equal(await count('SELECT count(*)::int n FROM club.users'), before, 'a blocked run writes nothing');
});

test('isolation hardening: caller-controlled configuration cannot satisfy the proof', async () => {
  const blocked = async (env, why, over = {}, fetchImpl = toLocal) => { const r = await certify({ expected: { ...LOCAL, ...over }, env, fetchImpl, run: async () => { throw new Error('must not run'); } }); assert.match(r.verdict, /^BLOCKED/, r.verdict); assert.equal(r.seeded, null); assert.match(r.error, why, r.error); };
  // EXPECTED_RAILWAY_* in the environment is ignored: the constants decide
  process.env.RAILWAY_ENVIRONMENT_ID = 'some-other-environment'; process.env.RAILWAY_PROJECT_ID = 'some-other-project';
  await blocked(baseEnv({ EXPECTED_RAILWAY_PROJECT_ID: 'some-other-project', EXPECTED_RAILWAY_ENVIRONMENT_ID: 'some-other-environment' }), /hosted project is the expected project/);
  process.env.RAILWAY_ENVIRONMENT_ID = TEST_ENVIRONMENT_ID; process.env.RAILWAY_PROJECT_ID = TEST_PROJECT_ID;
  // absent local Railway variables are a failure, not a pass
  const noRailway = baseEnv(); delete noRailway.RAILWAY_ENVIRONMENT_ID; delete noRailway.RAILWAY_PROJECT_ID;
  await blocked(noRailway, /local variables name the test environment/);
  // the database host must be the private test host (the rehearsal host is not)
  await blocked(baseEnv(), /private test host/, { databaseHosts: ['postgres.railway.internal'] });
  // a clone or replica shares the identity hash but cannot observe the lock held on the live database
  const clone = (url, init) => toLocal(String(url).replace(/nonce=[0-9a-f]{32}/, 'nonce=' + '0'.repeat(32)), init);
  await blocked(baseEnv(), /observed the lock/, {}, clone);
  // a second run is refused while the run lock is held elsewhere
  const holder = new pg.Client({ connectionString: dbUrl }); await holder.connect(); await holder.query('SELECT pg_advisory_lock(7204099)');
  try { await blocked(baseEnv(), /run lock/); } finally { await holder.query('SELECT pg_advisory_unlock_all()'); await holder.end(); }
  // the cleanup helper refuses a label that is not a generated run label (no wildcard can reach real rows)
  const { cleanupRun } = await import('../../scripts/certify-hosted.mjs');
  await assert.rejects(cleanupRun({ db: h.db, seed: { P: '%' } }), /generated synthetic run label/);
  await assert.rejects(cleanupRun({ db: h.db, seed: { P: 'synthetic-%' } }), /generated synthetic run label/);
});

test('cleanup also runs, and verifies, when a child fails or throws', async () => {
  const r = await certify({ expected: LOCAL, env: baseEnv(), fetchImpl: toLocal, run: async ({ label }) => ({ label, exitCode: label === 'remote-browser' ? 1 : 0, output: ['boom'] }) });
  assert.equal(r.verdict, 'FAILED'); assert.equal(r.cleanup.remaining, 0);
  const r2 = await certify({ expected: LOCAL, env: baseEnv(), fetchImpl: toLocal, run: async () => { throw new Error('child crashed'); } });
  assert.match(r2.verdict, /^FAILED/); assert.equal(r2.cleanup.remaining, 0); assert.equal(await count(`SELECT count(*)::int n FROM club.users WHERE email LIKE 'synthetic-%'`), 0);
});

test('an incomplete run is rejected: a suite that exits 0 without its closing line, a missing suite and an unknown suite all fail the verdict', async () => {
  const silent = await certify({ expected: LOCAL, env: baseEnv(), fetchImpl: toLocal, run: async (a) => { const r = await fakeRun([])(a); return a.label === 'backoffice-browser' ? { ...r, output: ['ok - 1 of 8'] } : r; } });
  assert.equal(silent.verdict, 'FAILED'); assert.deepEqual(silent.completeness.filter((c) => !c.ok).map((c) => c.label), ['backoffice-browser']); assert.equal(silent.cleanup.remaining, 0);
  const short = await certify({ expected: LOCAL, env: baseEnv(), fetchImpl: toLocal, run: async (a) => { const r = await fakeRun([])(a); return a.label === 'member-session-browser' ? { ...r, output: ['member-session-browser: all 20 checks passed'] } : r; } });
  assert.equal(short.verdict, 'FAILED', 'a different completed count is not the expected count');
  const ok = REQUIRED_SUITES.map((r) => ({ label: r.label, exitCode: 0, output: [DONE[r.label]] }));
  assert.ok(completeness(ok).every((c) => c.ok));
  assert.equal(completeness(ok.slice(0, 3)).find((c) => c.label === 'backoffice-browser').ok, false, 'a required suite that never ran fails');
  assert.equal(completeness([...ok, { label: 'extra', exitCode: 0, output: [] }]).some((c) => c.unexpected && !c.ok), true, 'a suite nobody required is not silently accepted');
  assert.equal(completeness(ok.map((c) => (c.label === 'remote-browser' ? { ...c, exitCode: 1 } : c))).find((c) => c.label === 'remote-browser').ok, false);
});

test('child processes get secrets only through their environment and their output is scrubbed', async () => {
  const { writeFileSync, mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'cert-')); const script = join(dir, 'echo.mjs');
  writeFileSync(script, 'console.log("argv=" + JSON.stringify(process.argv.slice(1)));console.log("token=" + process.env.SECRET_TOKEN);console.error("password " + process.env.SITE_PASSWORD);');
  const r = await runChild({ script, env: { SECRET_TOKEN: 'tok-1234567890', SITE_PASSWORD: 'pw-abcdefgh' }, secrets: ['tok-1234567890', 'pw-abcdefgh'], label: 'x' });
  const out = r.output.join('\n'); assert.ok(!out.includes('tok-1234567890') && !out.includes('pw-abcdefgh')); assert.match(out, /\[redacted\]/);
  assert.ok(!out.split('\n')[0].includes('tok-') && !out.split('\n')[0].includes('pw-'), 'argv holds only the script path');
});

// The runner image is built from ops/certify-runner/Dockerfile and contains ONLY what its COPY lines name. A script that imports a file the image lacks
// would fail before it wrote anything, but it would also make a hosted run impossible; this test builds that file tree and loads every entry the run uses.
import { mkdtempSync, mkdirSync, cpSync, readFileSync as rf, symlinkSync, writeFileSync as wf } from 'node:fs';
import { spawnSync as sp } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath as fu } from 'node:url';
test('the runner image tree can load every script a hosted run starts', () => {
  const repo = resolve(dirname(fu(import.meta.url)), '../..'); const img = mkdtempSync(join(tmpdir(), 'runner-image-'));
  for (const line of rf(join(repo, 'ops/certify-runner/Dockerfile'), 'utf8').split('\n').filter((l) => /^COPY /.test(l))) {
    const parts = line.replace(/^COPY /, '').trim().split(/\s+/), dest = parts.pop(); const toDir = dest.endsWith('/') || parts.length > 1;
    for (const src of parts) { const to = toDir ? join(img, dest, src.split('/').pop()) : join(img, dest); mkdirSync(dirname(to), { recursive: true }); cpSync(join(repo, src), to, { recursive: true }); }
  }
  // the image installs pg and playwright with npm; here pg comes from the workspace and playwright (not needed to LOAD the scripts) is a stub, so the test does not depend on the machine having it
  mkdirSync(join(img, 'node_modules/playwright'), { recursive: true }); symlinkSync(join(repo, 'node_modules/pg'), join(img, 'node_modules/pg'));
  wf(join(img, 'node_modules/playwright/package.json'), '{"name":"playwright","main":"index.cjs"}'); wf(join(img, 'node_modules/playwright/index.cjs'), 'module.exports={chromium:{}};'); wf(join(img, 'package.json'), '{"type":"module"}');
  const env = { PATH: process.env.PATH, HOME: process.env.HOME };
  for (const [file, extra, expect] of [
    ['scripts/certify-hosted.mjs', {}, null],
    ['scripts/verify-railway-release.mjs', {}, null],
    ['scripts/failure-injection.mjs', {}, null],
    ['tests/e2e/backoffice-browser.mjs', { BASE_URL: 'https://example.invalid' }, /hosted mode needs the run label/],   // the hosted backoffice journey needs nothing the image lacks (no harness, no server code)
    ['tests/e2e/backoffice-stale-responses.mjs', { BASE_URL: 'https://example.invalid' }, /hosted mode needs the run label/],   // controlled-response tests: loads with no harness and no server code
    ['tests/e2e/member-session-browser.mjs', { BASE_URL: 'https://example.invalid' }, /hosted mode needs the run label/],   // loads its imports, then stops at its own first check, before any network use
  ]) {
    const r = sp(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(join(img, file))})`], { cwd: img, env: { ...env, ...extra }, encoding: 'utf8', timeout: 30000 });
    assert.ok(!/ERR_MODULE_NOT_FOUND|Cannot find module/.test(r.stderr), `${file} imports something the runner image does not contain:\n${r.stderr.slice(0, 400)}`);
    if (expect) assert.match(r.stderr, expect, file);
  }
});

test('the remote-browser closing marker matches the line the suite really prints (request 8 failed on this)', () => {
  const src = rf(join(dirname(fu(import.meta.url)), '../e2e/club-browser.mjs'), 'utf8');
  const tpl = src.match(/console\.log\(`\\n\$\{results\.length\} (remote browser checks passed against) \$\{u\.origin\}`\)/);
  assert.ok(tpl, 'the remote closing line moved or changed: update REQUIRED_SUITES with it');
  const r = REQUIRED_SUITES.find((x) => x.label === 'remote-browser');
  assert.match(`13 ${tpl[1]} https://web-pr185-test.up.railway.app`, r.marker);
  assert.doesNotMatch('13 browser checks passed', r.marker, 'the local-mode line must not satisfy the hosted requirement');
  assert.equal(completeness([{ label: 'remote-browser', exitCode: 0, output: ['13 remote browser checks passed against https://x.example'] }]).find((c) => c.label === 'remote-browser').completed, true);
});

test('the bridged-account count covers every session-journey member, including sj10 and sj11 (request 8 failed on sj_)', async () => {
  const P = 'synthetic-' + 'ab12cd34ef'; const em = (n) => `${P}-${n}@example.invalid`;
  const names = ['member', 'sj1', 'sj2', 'sj3', 'sj4', 'sj5', 'sj6', 'sj7', 'sj8', 'sj9', 'sj10', 'sj11', 'valid', 'sj1x'];
  try {
    for (const n of names) await h.db.query(`INSERT INTO club.users(name,email,pw_hash,pw_salt,email_verified) VALUES($1,$2,'x','y',1)`, ['t ' + n, em(n)]);
    // member + sj1..sj11 except sj4 (the pre-existing holder) = 11; 'valid' and a look-alike 'sj1x' are not bridges
    assert.equal(await bridgedAccountCount(h.db, P), 11);
  } finally { await h.db.query(`DELETE FROM club.users WHERE email LIKE $1`, [P + '-%']); }
});
