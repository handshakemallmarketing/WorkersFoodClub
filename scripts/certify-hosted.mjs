#!/usr/bin/env node
/**
 * Hosted certification orchestrator for the isolated Railway TEST environment. One process does everything, so no credential is ever
 * printed, passed on a command line, put in a URL, evaluated by a shell or written to a file:
 *
 *   1. reports where it is running and refuses anything that is not the authorized test target
 *   2. proves the database it holds is the very database the hosted test service uses (see "Isolation proof")
 *   3. creates uniquely labelled synthetic identities, mints short-lived credentials in memory
 *   4. runs the release verifier and the remote browser suite as child processes (credentials only in their environment)
 *   5. checks the database effects the browser cannot see (preserved account, member number, no duplicates, reviewer audit)
 *   6. revokes the synthetic sessions and removes every row it created, then proves that nothing else changed
 *   7. prints a sanitized JSON report (no secrets)
 *
 * Inputs (all from the environment; none is logged):
 *   APP_URL, EXPECTED_COMMIT_SHA, SITE_PASSWORD     the isolated test site and its gate password
 *   DATABASE_URL, PREVIEW_API_AUTH_SECRET           the test environment's own values, injected e.g. by `railway run` (a LOCAL
 *                                                   process with Railway variables: the database URL must be reachable from there,
 *                                                   normally its public TCP proxy; this script never changes exposure)
 *   (the expected Railway project, environment and database host are constants in this file; they cannot be overridden from the
 *    environment. Only the programmatic `certify({ expected })` argument used by the local rehearsal tests can change them.)
 *
 * Isolation proof (fails closed). APP_ENV=preview alone proves nothing, so the script requires ALL of:
 *   - the hosted service, after the site gate, reports environment "preview", the expected Railway project, the expected `test`
 *     environment id (never the Live id) and the expected commit;
 *   - the hosted service's database identity (sha256 of the PostgreSQL system_identifier + database name, read server-side) is
 *     equal to the identity of the connection this process holds. A different cluster or a different database cannot match;
 *   - liveness nonce: this process takes a PostgreSQL advisory lock named by a fresh random nonce and the hosted service must
 *     observe that lock held. A restored backup, PITR clone or replica shares the identity hash but cannot observe a lock taken on
 *     the live primary, so only the one running database passes;
 *   - both sides reach the database by the private-network host of the test database (`postgres.railway.internal`), a name that
 *     only resolves inside the `test` environment (never the Live database, never a public proxy);
 *   - when `requireRailwayContext` (the default) this process itself must carry the test project and environment ids, so an
 *     absent variable is a failure, not a pass;
 *   - one certification run at a time: a session advisory lock refuses a concurrent run.
 */
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { dropInjections, listInjections, RUN_LOCK_KEY } from './failure-injection.mjs';
import { mintPreviewApiToken } from '../lib/preview-api-auth.js';
import { OPERATOR_ADMIN_ACTOR_ID } from '../lib/operator-tiers.js';

export const TEST_PROJECT_ID = '985c07e4-05ae-4f4d-80cb-3f5d58f2ff97';
export const TEST_ENVIRONMENT_ID = 'ba7d32c1-670f-44a1-89f6-42a1b0eb6c7a';
export const LIVE_ENVIRONMENT_ID = 'ab38df72-6ef2-49ae-b06c-014efe02eabd';
export const TEST_DATABASE_HOSTS = ['postgres.railway.internal'];
const FORBIDDEN_HOSTS = new Set(['workersfoodclub.com', 'www.workersfoodclub.com']);
const sha = (v) => createHash('sha256').update(v).digest('hex');
const b64 = (v) => createHash('sha256').update(v).digest('base64');

export const dbHost = (url) => { try { return new URL(url).hostname; } catch { return null; } };
export const dbIdentity = async (db) => { const r = (await db.query('SELECT system_identifier::text AS sid, current_database() AS db FROM pg_control_system()')).rows[0]; return sha(`${r.sid}/${r.db}`); };

/** Where is this process running? Observed facts only; `railway run` is a local process, so it is never reported as "inside Railway". */
export function describeExecution(env = process.env) {
  const injected = Boolean(env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_PROJECT_ID);
  const container = Boolean(env.RAILWAY_REPLICA_ID || env.RAILWAY_DEPLOYMENT_ID);
  const ci = Boolean(env.GITHUB_ACTIONS);
  return { location: ci ? 'ci-runner' : container ? 'railway-hosted-container (replica/deployment variables present)' : injected ? 'local-process-with-railway-variables-injected' : 'local-process-without-railway-variables',
    railwayProjectId: env.RAILWAY_PROJECT_ID || null, railwayEnvironmentId: env.RAILWAY_ENVIRONMENT_ID || null, railwayServiceId: env.RAILWAY_SERVICE_ID || null };
}

export async function openGate(appUrl, password, fetchImpl = fetch) {
  const gate = await fetchImpl(new URL('/_site-gate', appUrl), { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ password }) });
  const cookie = (gate.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  if (!cookie) throw new Error('the site gate did not accept the password (no cookie issued)');
  return cookie;
}

export async function proveIsolation({ db, appUrl, cookie, expected, fetchImpl = fetch, env = process.env, nonce, localHost }) {
  const checks = [];
  const need = (name, cond, detail) => { checks.push({ name, pass: Boolean(cond), ...(cond ? {} : { detail }) }); if (!cond) throw new Error(`isolation not proven: ${name}${detail ? ' (' + detail + ')' : ''}`); };
  need('target environment is not Live', expected.environmentId !== LIVE_ENVIRONMENT_ID, 'expected environment id is the Live id');
  const strict = expected.requireRailwayContext !== false;
  need('local variables name the test environment', strict ? env.RAILWAY_ENVIRONMENT_ID === expected.environmentId : !env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_ENVIRONMENT_ID === expected.environmentId, 'RAILWAY_ENVIRONMENT_ID absent or differs');
  need('local variables name the expected project', strict ? env.RAILWAY_PROJECT_ID === expected.projectId : !env.RAILWAY_PROJECT_ID || env.RAILWAY_PROJECT_ID === expected.projectId, 'RAILWAY_PROJECT_ID absent or differs');
  // The runner is itself code that writes to the test database, so its own source commit is proven too, not assumed from how it was deployed: a redeploy of the runner can build the branch tip instead of the pinned commit.
  need('this runner was built from the expected commit', strict ? env.RAILWAY_GIT_COMMIT_SHA === expected.commitSha : !env.RAILWAY_GIT_COMMIT_SHA || env.RAILWAY_GIT_COMMIT_SHA === expected.commitSha, `runner built from ${env.RAILWAY_GIT_COMMIT_SHA || 'an unknown commit'}`);
  need('this process reaches the database by the private test host', (expected.databaseHosts || TEST_DATABASE_HOSTS).includes(localHost), `host ${localHost}`);
  need('a liveness nonce is held', /^[0-9a-f]{32}$/.test(nonce || ''), 'nonce missing');
  const r = await fetchImpl(new URL('/api/db-health?probe=isolation-evidence&nonce=' + nonce, appUrl), { headers: { cookie }, redirect: 'error', signal: AbortSignal.timeout(15000) });
  need('hosted isolation evidence answered', r.ok, `HTTP ${r.status}`);
  const h = await r.json();
  need('hosted service reports environment preview', h.environment === 'preview', h.environment);
  need('hosted project is the expected project', h.railwayProjectId === expected.projectId, 'project id differs');
  need('hosted environment is the test environment', h.railwayEnvironmentId === expected.environmentId, 'environment id differs');
  need('hosted service is not in the Live environment', h.railwayEnvironmentId !== LIVE_ENVIRONMENT_ID, 'Live');
  need('hosted commit is the expected commit', h.commitSha === expected.commitSha, `running ${h.commitSha}`);
  const local = await dbIdentity(db);
  need('the database held here is the hosted service\'s database', local === h.databaseIdentitySha256, 'database identity differs');
  need('the hosted service reaches the same private database host', h.databaseHost === localHost, `hosted host ${h.databaseHost}`);
  need('the hosted service observed the lock this process holds (one live database instance)', h.nonceHeld === true, 'nonce not observed');
  return { checks, runner: { commitSha: env.RAILWAY_GIT_COMMIT_SHA || null }, hosted: { environment: h.environment, projectId: h.railwayProjectId, environmentId: h.railwayEnvironmentId, serviceId: h.railwayServiceId, commitSha: h.commitSha, databaseIdentitySha256: h.databaseIdentitySha256, databaseHost: h.databaseHost, nonceHeld: h.nonceHeld } };
}

/** Creates the synthetic identities. Every id carries the run label, so cleanup can only ever match what this run created. */
export async function seedRun({ db, runId, secret, now = Date.now(), out = {} }) {
  const P = `synthetic-${runId}`; const sec = Math.floor(now / 1000); Object.assign(out, { P, runId, accounts: {}, memberNumbers: {} });
  const num = (k) => '398' + sha(P + k).replace(/[a-f]/g, (c) => String(c.charCodeAt(0) % 10)).slice(0, 9);
  const mem = async (key, { memberState: state = 'ACTIVE', standing = 'ACTIVE', email, verified = true, phone = null }) => {
    const id = `${P}-${key}`; const n = num(key); out.memberNumbers[key] = n;
    await db.query(`INSERT INTO application_participant(participant_id,kind) VALUES($1,'PERSON')`, [`${id}-p`]);
    await db.query(`INSERT INTO application_membership(membership_id,participant_id,state,established_at,eligibility_policy_version,eligibility_evidence_ids,public_member_id,standing) VALUES($1,$2,$3,now(),'synthetic',ARRAY['synthetic'],$4,$5)`, [`${id}-m`, `${id}-p`, state, n, standing]);
    await db.query(`INSERT INTO membership_application(application_id,state,decided_at,decided_by,resulting_membership_id,full_name,email,verified_at,phone) VALUES($1,'APPROVED',now(),$2,$3,$4,$5,$6,$7)`, [`${id}-a`, `${id}-p`, `${id}-m`, `Synthetic ${key}`, email, verified ? new Date() : null, phone]);
    return { membershipId: `${id}-m`, participantId: `${id}-p`, number: n };
  };
  const migrated = async (key, { state = 'PROPOSED', ...m }) => {   // `state` is the crosswalk state; m.state/m.standing describe the membership
    const email = `${P}-${key}@example.invalid`; const mm = await mem(key, { ...m, email });
    const id = (await db.query(`INSERT INTO club.users(name,email,pw_hash,pw_salt,email_verified,party_size,notes) VALUES($1,$2,'x','y',1,3,'synthetic history') RETURNING id`, [`Synthetic ${key}`, email])).rows[0].id;
    await db.query(`INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason) VALUES($1,$2,$3,'synthetic proposal')`, [id, state, state === 'NO_MATCH' ? null : mm.membershipId]);
    const item = (await db.query(`INSERT INTO club.items(name) VALUES($1) RETURNING id`, [`${P}-${key}-item`])).rows[0].id;
    await db.query(`INSERT INTO club.votes(item_id,voter,ip_hash) VALUES($1,$2,'synthetic')`, [item, 'u:' + id]);
    await db.query(`INSERT INTO club.login_events(user_id,result) VALUES($1,'synthetic')`, [id]);
    const legacy = `legacy${randomBytes(18).toString('hex')}`;
    await db.query(`INSERT INTO club.sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)`, [b64(legacy), id, now + 3600_000]);
    const version = (await db.query('SELECT proposed_at::text v FROM club.identity_crosswalk WHERE account_id=$1', [id])).rows[0].v;
    out.accounts[key] = { id, email, membershipId: mm.membershipId, number: mm.number, version, legacy, itemId: item };
  };
  await migrated('valid', {}); await migrated('replay', {}); await migrated('ui', {}); await migrated('quarantined', { state: 'QUARANTINED' }); await migrated('unverified', { verified: false });
  await migrated('ineligible', { memberState: 'SUSPENDED', standing: 'SUSPENDED' }); await migrated('conflict', {});
  // conflict: a different account is already CONFIRMED against the membership that the "conflict" account proposes
  const other = (await db.query(`INSERT INTO club.users(name,email,pw_hash,pw_salt) VALUES('Synthetic holder',$1,'x','y') RETURNING id`, [`${P}-holder@example.invalid`])).rows[0].id;
  await db.query(`INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason,reviewed_by,reviewed_at) VALUES($1,'CONFIRMED',$2,'synthetic earlier link','synthetic',now())`, [other, out.accounts.conflict.membershipId]);
  out.holderAccountId = other;
  // members for the browser sign-in and session-lifecycle journey (tests/e2e/member-session-browser.mjs): phone-verifiable; sj3 restricted; sj4 shares its email with an existing club account
  out.sessionJourney = {};
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) { const k = 'sj' + n; await mem(k, { memberState: n === 3 ? 'INACTIVE' : 'ACTIVE', standing: n === 3 ? 'INITIAL_FEE_DUE' : 'ACTIVE', email: `${P}-${k}@example.invalid`, phone: `+2335590${String(n).padStart(4, '0')}` }); out.sessionJourney[k] = out.memberNumbers[k]; }
  await db.query(`INSERT INTO club.users(name,email,pw_hash,pw_salt,email_verified) VALUES('Synthetic sj4 holder',$1,'x','y',1)`, [`${P}-sj4@example.invalid`]);
  const canon = await mem('member', { email: `${P}-member@example.invalid` }); out.member = canon;
  const memberToken = 'wfc_' + randomBytes(24).toString('base64url'); out.memberSessionId = 'member-session:' + sha(memberToken);
  await db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')`, [out.memberSessionId, canon.membershipId, canon.participantId]);
  // backoffice page journey (tests/e2e/backoffice-browser.mjs, hosted mode): two run-labelled participants and two run-labelled grants, one global and one limited to a target prefix.
  // They are read only by the page; cleanup removes them by label, and the grant digest of every other row must be unchanged.
  out.backoffice = { grantor: `${P}-bo-grantor`, grantee: `${P}-bo-grantee`, grants: [`${P}-bo-global`, `${P}-bo-scoped`] };
  for (const id of [out.backoffice.grantor, out.backoffice.grantee]) await db.query(`INSERT INTO application_participant(participant_id,kind) VALUES($1,'PERSON')`, [id]);
  await db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,valid_from) VALUES($1,$2,$3,ARRAY['operator:catalog.manage'],now()-interval '1 day')`, [out.backoffice.grants[0], out.backoffice.grantor, out.backoffice.grantee]);
  await db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,valid_from,target_prefix) VALUES($1,$2,$3,ARRAY['operator:support.manage'],now()-interval '1 day','catalog/')`, [out.backoffice.grants[1], out.backoffice.grantor, out.backoffice.grantee]);
  const tok = (scopes, offset = 0, ttl = 900) => mintPreviewApiToken({ secret, subject: `${P}-emp`, actorId: `${P}-emp`, scopes, issuedAt: sec + offset, expiresAt: sec + offset + ttl });
  const validToken = 'wfc_' + randomBytes(24).toString('base64url'), revokedToken = 'wfc_' + randomBytes(24).toString('base64url');
  const a = out.accounts.valid; const vp = (await db.query('SELECT participant_id FROM application_membership WHERE membership_id=$1', [a.membershipId])).rows[0].participant_id;
  await db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')`, ['member-session:' + sha(validToken), a.membershipId, vp]);
  await db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at,revoked_at,state) VALUES($1,$2,$3,now()+interval '1 hour',now(),'REVOKED')`, ['member-session:' + sha(revokedToken), canon.membershipId, canon.participantId]);
  // the backoffice, like catalog administration, admits only the preview admin operator actor: synthetic scope-limited credentials for it
  const tokAdmin = (scopes) => mintPreviewApiToken({ secret, subject: `${P}-bo`, actorId: OPERATOR_ADMIN_ACTOR_ID, scopes, issuedAt: sec, expiresAt: sec + 900 });
  out.secrets = { boCatalog: tokAdmin(['operator:catalog.manage']), boSupport: tokAdmin(['operator:support.manage']), validToken, revokedToken, memberToken, catalog: tok(['operator:catalog.manage']), broadcast: tok(['operator:broadcast.manage']), support: tok(['operator:support.manage']), owner: tok(['authority:owner']), expired: tok(['operator:support.manage'], -7200, 60) };
  return out;
}

const assertLabel = (P) => { if (!/^synthetic-[0-9a-f]{10}$/.test(String(P))) throw new Error('refusing to use a label that is not a generated synthetic run label'); return P; };
export const snapshot = async (db, P) => { assertLabel(P); return Object.fromEntries(await Promise.all([
  ['participants', `SELECT count(*)::int n FROM application_participant WHERE participant_id NOT LIKE '${P}%'`], ['memberships', `SELECT count(*)::int n FROM application_membership WHERE membership_id NOT LIKE '${P}%'`],
  ['grants', 'SELECT count(*)::int n FROM application_authority_grant'], ['member_sessions', `SELECT count(*)::int n FROM member_session WHERE membership_id NOT LIKE '${P}%'`],
  ['club_users', `SELECT count(*)::int n FROM club.users WHERE email NOT LIKE '${P}%'`], ['crosswalk', `SELECT count(*)::int n FROM club.identity_crosswalk x WHERE NOT EXISTS (SELECT 1 FROM club.users u WHERE u.id=x.account_id AND u.email LIKE '${P}%')`],
  ['audit_log', `SELECT count(*)::int n FROM club.audit_log WHERE actor_email NOT LIKE 'employee:${P}-%'`], ['items', `SELECT count(*)::int n FROM club.items WHERE name NOT LIKE '${P}-%'`], ['employee_access', `SELECT count(*)::int n FROM club.employee_access WHERE subject NOT LIKE '${P}-%'`],
  // Content digests, not only counts: a read-only journey (the backoffice views especially) must leave canonical rows byte-for-byte unchanged,
  // including immutable member numbers, grant validity/revocation, identity bindings and employee sessions.
  ['membership_digest', `SELECT coalesce(md5(string_agg(membership_id||':'||coalesce(public_member_id,'')||':'||state||':'||standing, '|' ORDER BY membership_id)), '') n FROM application_membership WHERE membership_id NOT LIKE '${P}%'`],
  ['grant_digest', `SELECT coalesce(md5(string_agg(grant_id||':'||actor_id||':'||array_to_string(actions, ',')||':'||valid_from::text||':'||coalesce(valid_until::text,'')||':'||coalesce(revoked_at::text,'')||':'||coalesce(target_prefix,''), '|' ORDER BY grant_id)), '') n FROM application_authority_grant`],
  ['binding_digest', `SELECT coalesce(md5(string_agg(binding_id||':'||participant_id||':'||state, '|' ORDER BY binding_id)), '') n FROM application_identity_binding`],
  ['employee_sessions', `SELECT count(*)::int n FROM employee_session WHERE participant_id NOT LIKE '${P}%'`],
].map(async ([k, q]) => [k, (await db.query(q)).rows[0].n]))); };

export async function cleanupRun({ db, seed }) {
  // Everything is matched by the run label, so cleanup works on a partial seed and can never match a row this run did not create.
  const P = assertLabel(seed.P);
  // the session journey injects logout failures with row-scoped, self-disarming triggers; drop this run's before anything else is deleted (a no-op when none exist)
  await dropInjections(db, P);
  const ids = (await db.query(`SELECT id FROM club.users WHERE email LIKE $1`, [`${P}-%@example.invalid`])).rows.map((r) => r.id);
  await db.query(`UPDATE member_session SET revoked_at = now(), state = 'REVOKED' WHERE membership_id LIKE $1 AND revoked_at IS NULL`, [`${P}-%`]);
  await db.query(`DELETE FROM club.sessions WHERE user_id = ANY($1::int[])`, [ids]);
  await db.query(`DELETE FROM club.employee_access WHERE subject = $1 OR actor_id = $1`, [`${P}-emp`]);
  await db.query(`DELETE FROM club.votes WHERE voter = ANY($1::text[])`, [ids.map((i) => 'u:' + i)]);
  await db.query(`DELETE FROM club.login_events WHERE user_id = ANY($1::int[])`, [ids]);
  await db.query(`DELETE FROM club.identity_crosswalk WHERE account_id = ANY($1::int[])`, [ids]);
  await db.query(`DELETE FROM club.audit_log WHERE actor_email LIKE $1 OR target = ANY($2::text[])`, [`employee:${P}-%`, ids.map((i) => 'account ' + i)]);
  await db.query(`DELETE FROM club.items WHERE name LIKE $1`, [`${P}-%`]);
  await db.query(`DELETE FROM club.users WHERE id = ANY($1::int[])`, [ids]);
  await db.query(`DELETE FROM member_session WHERE membership_id LIKE $1`, [`${P}-%`]);
  await db.query(`DELETE FROM membership_application WHERE application_id LIKE $1`, [`${P}-%`]);
  await db.query(`DELETE FROM application_membership WHERE membership_id LIKE $1`, [`${P}-%`]);
  await db.query(`DELETE FROM application_authority_grant WHERE grant_id LIKE $1`, [`${P}-bo-%`]);
  await db.query(`DELETE FROM application_participant WHERE participant_id LIKE $1`, [`${P}-%`]);
  const left = (await Promise.all([`SELECT count(*)::int n FROM club.users WHERE email LIKE '${P}-%'`, `SELECT count(*)::int n FROM application_membership WHERE membership_id LIKE '${P}-%'`, `SELECT count(*)::int n FROM application_participant WHERE participant_id LIKE '${P}-%'`, `SELECT count(*)::int n FROM member_session WHERE membership_id LIKE '${P}-%'`, `SELECT count(*)::int n FROM application_authority_grant WHERE grant_id LIKE '${P}-bo-%'`, `SELECT count(*)::int n FROM club.audit_log WHERE actor_email LIKE 'employee:${P}-%'`, `SELECT count(*)::int n FROM club.items WHERE name LIKE '${P}-%'`, `SELECT count(*)::int n FROM club.employee_access WHERE subject LIKE '${P}-%'`, `SELECT count(*)::int n FROM club.votes WHERE voter = ANY(ARRAY[${ids.map((i) => `'u:${i}'`).join(',') || "''"}])`].map((q) => db.query(q)))).map((r) => r.rows[0].n);
  return { remaining: left.reduce((a, b) => a + b, 0) };
}

/** Every suite a hosted verdict depends on, with the line it prints only after its last check. A suite that exits 0 without printing it did not finish, and a run that lacks a suite is incomplete. */
export const REQUIRED_SUITES = [
  { label: 'release-verifier', marker: /"ok":\s*true/, expected: null },
  { label: 'remote-browser', marker: /\b\d+ remote browser checks passed against https:\/\//, expected: null },   // the line tests/e2e/club-browser.mjs prints in its remote mode
  { label: 'member-session-browser', marker: /member-session-browser: all 25 checks passed/, expected: 25 },
  { label: 'backoffice-browser', marker: /backoffice-browser \(hosted\): all 8 checks passed/, expected: 8 },
  { label: 'backoffice-stale-responses', marker: /backoffice-stale-responses \(hosted\): all 9 checks passed/, expected: 9 },   // controlled-response tests against the hosted UI: real server answers held and released by the browser
];
export const completeness = (children) => REQUIRED_SUITES.map((r) => {
  const c = (children || []).find((x) => x.label === r.label); const done = Boolean(c) && c.exitCode === 0 && (c.output || []).some((l) => r.marker.test(l));
  return { label: r.label, expectedChecks: r.expected, ran: Boolean(c), exitCode: c ? c.exitCode : null, completed: done, ok: done };
}).concat((children || []).filter((x) => !REQUIRED_SUITES.some((r) => r.label === x.label)).map((x) => ({ label: x.label, ran: true, exitCode: x.exitCode, completed: false, ok: false, unexpected: true })));

/** Child process whose output is scrubbed of every secret before it is kept. Secrets are only in `env`, never in argv. */
export function runChild({ script, env, secrets, label }) {
  return new Promise((resolve) => {
    const scrub = (t) => secrets.filter((s) => s && s.length > 3).reduce((x, s) => x.split(s).join('[redacted]'), String(t));
    const p = spawn(process.execPath, [script], { env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_PATH: process.env.NODE_PATH || '', ...(process.env.PLAYWRIGHT_BROWSERS_PATH ? { PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH } : {}), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => resolve({ label, exitCode: code, output: scrub(out).split('\n').filter(Boolean).slice(-400) }));
    p.on('error', (e) => resolve({ label, exitCode: 127, output: [scrub(e.message)] }));
  });
}

export async function certify({ env = process.env, fetchImpl = fetch, run = runChild, log = () => {}, expected: expectedOverride = {} } = {}) {
  const need = (k) => { if (!env[k]) throw new Error(`${k} is required`); return env[k]; };
  const appUrl = need('APP_URL'), sha40 = need('EXPECTED_COMMIT_SHA'), password = need('SITE_PASSWORD'), secret = need('PREVIEW_API_AUTH_SECRET'), dbUrl = need('DATABASE_URL');
  const u = new URL(appUrl); if (u.protocol !== 'https:' || FORBIDDEN_HOSTS.has(u.hostname) || u.pathname !== '/' || u.search || u.username) throw new Error('APP_URL must be a bare https origin that is not a production domain');
  if (!/^[0-9a-f]{40}$/.test(sha40)) throw new Error('EXPECTED_COMMIT_SHA must be 40 hex');
  if (secret.length < 32) throw new Error('PREVIEW_API_AUTH_SECRET must be at least 32 characters');
  const expected = { projectId: TEST_PROJECT_ID, environmentId: TEST_ENVIRONMENT_ID, databaseHosts: TEST_DATABASE_HOSTS, requireRailwayContext: true, ...expectedOverride, commitSha: sha40 };
  const report = { startedAt: new Date().toISOString(), commit: sha40, appOrigin: u.origin, execution: describeExecution(env), isolation: null, seeded: null, children: [], database: null, cleanup: null, verdict: 'NOT RUN' };
  const db = new pg.Pool({ connectionString: dbUrl, max: 2, connectionTimeoutMillis: 10000 });
  let seed = null; let before = null; let lock = null;   // `seed` is set before any row is written, so a failure half way through is still cleaned up
  try {
    await db.query('SELECT 1');   // network reachability of the database from this execution location
    lock = await db.connect();   // one dedicated session holds the run lock and the liveness-nonce lock for the whole run
    if (!(await lock.query('SELECT pg_try_advisory_lock($1) AS g', [RUN_LOCK_KEY])).rows[0].g) throw new Error('another certification run holds the run lock');
    const nonce = randomBytes(16).toString('hex'); await lock.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', ['wfc-isolation:' + nonce]);
    const cookie = await openGate(appUrl, password, fetchImpl);
    report.isolation = await proveIsolation({ db, appUrl, cookie, expected, fetchImpl, env, nonce, localHost: dbHost(dbUrl) });
    const runId = randomBytes(5).toString('hex'); before = await snapshot(db, `synthetic-${runId}`);
    seed = { P: `synthetic-${runId}` }; await seedRun({ db, runId, secret, out: seed });
    report.seeded = { runId, label: seed.P, accounts: Object.keys(seed.accounts), employees: ['catalog', 'broadcast', 'support', 'owner', 'expired'] };
    const secrets = [password, secret, dbUrl, ...Object.values(seed.secrets), ...Object.values(seed.accounts).map((a) => a.legacy)];
    const common = { APP_URL: appUrl, BASE_URL: appUrl, EXPECTED_COMMIT_SHA: sha40, SITE_PASSWORD: password };
    report.children.push(await run({ script: fileURLToPath(new URL('./verify-railway-release.mjs', import.meta.url)), env: { ...common, EXPECTED_APP_ENV: 'preview' }, secrets, label: 'release-verifier' }));
    const fixtures = JSON.stringify(Object.fromEntries(Object.entries(seed.accounts).map(([k, a]) => [k, { account_id: a.id, membership_id: a.membershipId, version: a.version, legacy: a.legacy }])));
    report.children.push(await run({ script: fileURLToPath(new URL('../tests/e2e/club-browser.mjs', import.meta.url)), env: { ...common, MEMBER_TEST_TOKEN: seed.secrets.memberToken, VALID_MEMBER_TOKEN: seed.secrets.validToken, REVOKED_MEMBER_TOKEN: seed.secrets.revokedToken, EMPLOYEE_TEST_TOKEN: seed.secrets.catalog, BACKOFFICE_CATALOG_TOKEN: seed.secrets.boCatalog, BACKOFFICE_SUPPORT_TOKEN: seed.secrets.boSupport, SUPPORT_TEST_TOKEN: seed.secrets.support, BROADCAST_TEST_TOKEN: seed.secrets.broadcast, EXPIRED_TEST_TOKEN: seed.secrets.expired, CROSSWALK_FIXTURES: fixtures, CERTIFY_REMOTE: '1' }, secrets, label: 'remote-browser' }));
    report.children.push(await run({ script: fileURLToPath(new URL('../tests/e2e/member-session-browser.mjs', import.meta.url)), env: { ...common, DATABASE_URL: dbUrl, SESSION_JOURNEY_LABEL: seed.P, SESSION_JOURNEY_FIXTURES: JSON.stringify(seed.sessionJourney) }, secrets, label: 'member-session-browser' }));
    report.children.push(await run({ script: fileURLToPath(new URL('../tests/e2e/backoffice-browser.mjs', import.meta.url)), env: { ...common, SESSION_JOURNEY_LABEL: seed.P, BACKOFFICE_GRANTEE: seed.backoffice.grantee }, secrets, label: 'backoffice-browser' }));
    report.children.push(await run({ script: fileURLToPath(new URL('../tests/e2e/backoffice-stale-responses.mjs', import.meta.url)), env: { ...common, SESSION_JOURNEY_LABEL: seed.P, BACKOFFICE_GRANTEE: seed.backoffice.grantee, BACKOFFICE_GRANTOR: seed.backoffice.grantor, BACKOFFICE_SUPPORT_TOKEN: seed.secrets.boSupport, BACKOFFICE_CATALOG_TOKEN: seed.secrets.boCatalog }, secrets, label: 'backoffice-stale-responses' }));
    report.database = await databaseEffects({ db, seed });
    report.completeness = completeness(report.children);
    const childrenOk = report.children.every((c) => c.exitCode === 0) && report.completeness.every((c) => c.ok), dbOk = report.database.every((c) => c.pass);
    report.verdict = childrenOk && dbOk ? 'HOSTED VERIFIED (preview authentication; not a production identity provider)' : 'FAILED';
  } catch (e) {
    report.error = String(e.message).split('\n')[0]; report.verdict = report.isolation ? 'FAILED' : 'BLOCKED (isolation or access not established; nothing was written)';
  } finally {
    if (seed) {
      try { report.cleanup = await cleanupRun({ db, seed }); const strays = await listInjections(db, 'all'); report.cleanup.injectionObjectsRemaining = strays.triggers.length + strays.functions.length; if (report.cleanup.injectionObjectsRemaining) report.cleanup.remaining += report.cleanup.injectionObjectsRemaining; const after = await snapshot(db, seed.P); report.cleanup.nonSyntheticRowsUnchanged = JSON.stringify(before) === JSON.stringify(after); }
      catch (e) { report.cleanup = { error: String(e.message).split('\n')[0] }; report.verdict = 'FAILED'; }
      if (report.cleanup.remaining !== 0 || report.cleanup.nonSyntheticRowsUnchanged === false) report.verdict = 'FAILED';
    }
    if (lock) { await lock.query('SELECT pg_advisory_unlock_all()').catch(() => {}); lock.release(); }
    await db.end().catch(() => {}); report.finishedAt = new Date().toISOString();
  }
  return report;
}

/** Accounts the sign-ins legitimately bridged: the canonical member's, and one per session-journey member (sj1, sj2, ... sj11 and any later ones; sj4 is the pre-existing holder, not a bridge). A single-character SQL wildcard here once missed sj10 and sj11. */
export async function bridgedAccountCount(db, P) {
  const r = await db.query(`SELECT count(*)::int n FROM club.users WHERE email = $1 OR (email ~ $2 AND email <> $3)`, [`${P}-member@example.invalid`, `^${P}-sj[0-9]+@example\\.invalid$`, `${P}-sj4@example.invalid`]);
  return r.rows[0].n;
}

/** What the browser cannot see: the preserved account, the member number, no duplicates, reviewer attribution. */
export async function databaseEffects({ db, seed }) {
  const checks = []; const add = (id, name, pass, detail) => checks.push({ id, name, pass: Boolean(pass), ...(pass ? {} : { detail }) });
  const v = seed.accounts.valid, q = async (s, p) => (await db.query(s, p)).rows;
  const cw = (await q('SELECT state, reviewed_by FROM club.identity_crosswalk WHERE account_id=$1', [v.id]))[0];
  add('J11', 'the eligible proposal is CONFIRMED', cw?.state === 'CONFIRMED', cw?.state);
  add('J11', 'the proposal confirmed by clicking the real review button is CONFIRMED', (await q('SELECT state FROM club.identity_crosswalk WHERE account_id=$1', [seed.accounts.ui.id]))[0]?.state === 'CONFIRMED');
  add('J12', 'the original migrated account id is preserved', (await q('SELECT 1 FROM club.users WHERE id=$1 AND email=$2', [v.id, v.email])).length === 1);
  add('J13', 'the canonical member number is unchanged', (await q('SELECT public_member_id p FROM application_membership WHERE membership_id=$1', [v.membershipId]))[0]?.p === v.number);
  const hist = (await q('SELECT (SELECT count(*) FROM club.votes WHERE voter=$1)::int v, (SELECT count(*) FROM club.login_events WHERE user_id=$2)::int l, (SELECT notes FROM club.users WHERE id=$2) n', ['u:' + v.id, v.id]))[0];
  add('J14', 'votes, login history and notes remain on the account', hist.v === 1 && hist.l === 1 && hist.n === 'synthetic history', JSON.stringify(hist));
  const sj = Object.keys(seed.sessionJourney || {}).length; const expectedMemberships = Object.keys(seed.accounts).length + 1 + sj, expectedAccounts = Object.keys(seed.accounts).length + 1 + (sj ? 1 : 0);   // + the session-journey members, and the one pre-existing account that makes sj4 a conflict;   // memberships: each migrated account's + the canonical member's; accounts: each migrated account + the earlier-link holder (+1 bridged account for the canonical member, counted separately)
  const counts = (await q(`SELECT (SELECT count(*) FROM application_membership WHERE membership_id LIKE $1)::int m, (SELECT count(*) FROM club.users WHERE email LIKE $2)::int u`, [`${seed.P}-%`, `${seed.P}-%@example.invalid`]))[0];
  const bridged = await bridgedAccountCount(db, seed.P);   // signing in the synthetic canonical member legitimately creates exactly one bridged account
  add('J16', 'no duplicate membership or account was created (the signed-in canonical member has at most one bridged account)', counts.m === expectedMemberships && bridged <= 1 + sj && counts.u === expectedAccounts + bridged, JSON.stringify({ ...counts, bridged }));
  add('J21', 'the replay produced exactly one confirmation audit event', (await q(`SELECT count(*)::int n FROM club.audit_log WHERE action='crosswalk.confirm' AND target=$1`, ['account ' + v.id]))[0].n === 1);
  const au = (await q(`SELECT actor_email FROM club.audit_log WHERE action='crosswalk.confirm' AND target=$1`, ['account ' + v.id]))[0];
  add('J28', 'the audit event is attributed to the reviewing employee', au?.actor_email === `employee:${seed.P}-emp` && cw?.reviewed_by === `employee:${seed.P}-emp`, au?.actor_email);
  for (const k of ['quarantined', 'unverified', 'ineligible', 'conflict']) add(k === 'quarantined' ? 'J17' : k === 'unverified' ? 'J18' : k === 'ineligible' ? 'J19' : 'J20', `${k} proposal stayed unconfirmed`, (await q('SELECT state FROM club.identity_crosswalk WHERE account_id=$1', [seed.accounts[k].id]))[0].state === (k === 'quarantined' ? 'QUARANTINED' : 'PROPOSED'));
  add('J25', 'the legacy password-era session of the confirmed account is gone (sessions opened from a member session are not legacy)', (await q('SELECT count(*)::int n FROM club.sessions WHERE user_id=$1 AND member_session_id IS NULL', [v.id]))[0].n === 0);
  add('J24', 'employee authority created no grant or membership (only the two labelled backoffice fixture grants exist)', (await q(`SELECT count(*)::int n FROM application_authority_grant WHERE (actor_id LIKE $1 OR grantor_id LIKE $1) AND grant_id NOT LIKE $2`, [`${seed.P}%`, `${seed.P}-bo-%`]))[0].n === 0);
  const bog = await q(`SELECT grant_id, target_prefix, revoked_at FROM application_authority_grant WHERE grant_id LIKE $1 ORDER BY grant_id`, [`${seed.P}-bo-%`]);
  add('J29', 'the read-only backoffice journey left its two fixture grants exactly as seeded (one global, one scoped, none revoked)', bog.length === 2 && bog[0].target_prefix === null && bog[1].target_prefix === 'catalog/' && bog.every((g) => g.revoked_at === null), JSON.stringify(bog));
  return checks;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await certify();
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.verdict.startsWith('HOSTED VERIFIED') ? 0 : 1;
}
