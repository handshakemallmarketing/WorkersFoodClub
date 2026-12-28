import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startHarness } from './club-harness.mjs';
import { installInjection, installInjectionLocal, dropInjections, listInjections, ddlFor, names, TIMEOUTS } from '../../scripts/failure-injection.mjs';

const LABEL = 'synthetic-0123456789', OTHER = 'synthetic-abcdef0123';
import { createHash, randomBytes } from 'node:crypto';
const SID = (n) => 'member-session:' + createHash('sha256').update(String(n)).digest('hex');
const fresh = () => 'synthetic-' + randomBytes(5).toString('hex');
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

// a synthetic member of the run (the shape certify-hosted seeds) plus a member of ANOTHER run and a non-synthetic member
async function member(id, n) {
  await h.db.query(`INSERT INTO application_participant(participant_id,kind) VALUES($1,'PERSON') ON CONFLICT DO NOTHING`, [`${id}-p`]);
  await h.db.query(`INSERT INTO application_membership(membership_id,participant_id,state,established_at,eligibility_policy_version,eligibility_evidence_ids,public_member_id,standing) VALUES($1,$2,'ACTIVE',now(),'t',ARRAY['t'],$3,'ACTIVE')`, [`${id}-m`.replace(/-m-m$/, '-m'), `${id}-p`, '39800000' + String(n).padStart(4, '0')]);
}
const mid = (label, k) => `${label}-sj${k}-m`;
const sess = (m, sid) => h.db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')`, [sid, m, m.replace(/-m$/, '-p')]);
const revoke = (m) => h.db.query(`UPDATE member_session SET state='REVOKED', revoked_at=now() WHERE membership_id=$1`, [m]);

test('the rendered DDL is exactly what the approval package shows, and it is scoped by the exact synthetic membership', () => {
  const [fn, trg] = ddlFor({ label: LABEL, kind: 'revoke', membershipId: mid(LABEL, 2), expiresAt: Date.UTC(2026, 11, 28, 12, 0, 0) });
  assert.match(fn, /OLD\.membership_id = 'synthetic-0123456789-sj2-m'/); assert.match(fn, /now\(\) < '2026-12-28T12:00:00\.000Z'::timestamptz/);
  assert.equal(trg, "CREATE TRIGGER wfc_inject_0123456789_revoke_trg BEFORE UPDATE ON public.member_session FOR EACH ROW WHEN (OLD.membership_id = 'synthetic-0123456789-sj2-m') EXECUTE FUNCTION public.wfc_inject_0123456789_revoke_fn()");
  // refusals: another run's member, a non-synthetic id, a label that is not generated, injection into a quoted string
  assert.throws(() => ddlFor({ label: LABEL, kind: 'revoke', membershipId: mid(OTHER, 2), expiresAt: 0 }));
  assert.throws(() => ddlFor({ label: LABEL, kind: 'revoke', membershipId: 'm2', expiresAt: 0 }));
  assert.throws(() => ddlFor({ label: LABEL, kind: 'revoke', membershipId: `${LABEL}-sj2-m' OR '1'='1`, expiresAt: 0 }));
  assert.throws(() => names("synthetic-0123456789'; DROP", 'revoke'));
  assert.throws(() => ddlFor({ label: LABEL, kind: 'delete', membershipId: mid(LABEL, 2), memberSessionId: "member-session:x' OR 1=1", expiresAt: 0 }));
});

test('failure fires for exactly one synthetic row; another run, a non-synthetic row and the same run\'s other member are unaffected', async () => {
  const L = fresh(), O = fresh(), a = mid(L, 2), b = mid(L, 3), o = mid(O, 2);
  for (const [m, n] of [[a, 1], [b, 2], [o, 3], ['plain-member-m', 4]]) await member(m.replace(/-m$/, ''), n);
  for (const m of [a, b, o, 'plain-member-m']) await sess(m, SID(m));
  await installInjection(h.db, { label: L, kind: 'revoke', membershipId: a });
  await assert.rejects(revoke(a), /injected logout failure/);
  for (const m of [b, o, 'plain-member-m']) await revoke(m);   // all succeed
  assert.equal((await h.db.query(`SELECT state FROM member_session WHERE membership_id=$1`, [a])).rows[0].state, 'ACTIVE');
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM member_session WHERE membership_id = ANY($1) AND state='REVOKED'`, [[b, o, 'plain-member-m']])).rows[0].n, 3);
  await dropInjections(h.db, L); await revoke(a);
});

test('the delete injection is scoped to one member session\'s club row', async () => {
  const L = fresh(), a = mid(L, 4), b = mid(L, 5); await member(a.replace(/-m$/, ''), 5); await member(b.replace(/-m$/, ''), 6);
  await sess(a, SID(a)); await sess(b, SID(b));
  const club = async (sid, email) => { const u = (await h.db.query(`INSERT INTO club.users(name,email,pw_hash,pw_salt) VALUES('x',$1,'x','y') RETURNING id`, [email])).rows[0].id; await h.db.query(`INSERT INTO club.sessions(token_hash,user_id,expires_at,member_session_id) VALUES($1,$2,$3,$4)`, ['h' + sid.slice(-8) + email, u, Date.now() + 60000, sid]); };
  await club(SID(a), 'a@x.invalid'); await club(SID(b), 'b@x.invalid');
  await installInjection(h.db, { label: L, kind: 'delete', membershipId: a, memberSessionId: SID(a) });
  await assert.rejects(h.db.query(`DELETE FROM club.sessions WHERE member_session_id=$1`, [SID(a)]), /injected logout failure/);
  await h.db.query(`DELETE FROM club.sessions WHERE member_session_id=$1`, [SID(b)]);
  await dropInjections(h.db, L); await h.db.query(`DELETE FROM club.sessions WHERE member_session_id=$1`, [SID(a)]);
});

test('an injection disarms itself at its expiry even if nobody cleans it up', async () => {
  const L = fresh(), a = mid(L, 6); await member(a.replace(/-m$/, ''), 7); await sess(a, SID(a));
  await installInjection(h.db, { label: L, kind: 'revoke', membershipId: a, ttlMs: 1500 });
  await assert.rejects(revoke(a), /injected/); await new Promise((r) => setTimeout(r, 1700)); await revoke(a);   // no error after expiry
  assert.equal((await listInjections(h.db, L)).triggers.length, 1, 'still installed, but inert');
  await dropInjections(h.db, L);
});

test('waits are bounded: a blocked installer or cleanup fails within the lock timeout, rolls back completely, and leaves nothing half installed', async () => {
  assert.deepEqual(TIMEOUTS, { lock: '2s', statement: '5s', idle: '10s' });
  const L = fresh(), a = mid(L, 1); await member(a.replace(/-m$/, ''), 8);
  const blocker = await h.db.connect(); await blocker.query('BEGIN'); await blocker.query('LOCK TABLE public.member_session IN ACCESS EXCLUSIVE MODE');
  try {
    const t0 = Date.now(); await assert.rejects(installInjection(h.db, { label: L, kind: 'revoke', membershipId: a }), (e) => e.code === '55P03');
    assert.ok(Date.now() - t0 < 15000, `gave up in ${Date.now() - t0} ms`);
  } finally { await blocker.query('ROLLBACK'); blocker.release(); }
  assert.deepEqual(await listInjections(h.db, L), { triggers: [], functions: [] }, 'the function created before the failed trigger was rolled back too');
  // a cleanup blocked the same way also gives up promptly, and succeeds as soon as the lock is gone
  await installInjection(h.db, { label: L, kind: 'revoke', membershipId: a });
  const blocker2 = await h.db.connect(); await blocker2.query('BEGIN'); await blocker2.query('LOCK TABLE public.member_session IN ACCESS SHARE MODE'); await blocker2.query('LOCK TABLE public.member_session IN SHARE MODE');
  try { const t0 = Date.now(); await assert.rejects(dropInjections(h.db, L), (e) => e.code === '55P03'); assert.ok(Date.now() - t0 < 15000); } finally { await blocker2.query('ROLLBACK'); blocker2.release(); }
  assert.equal((await dropInjections(h.db, L)).remaining, 0);
});

test('cleanup is independently executable after the installing process is gone: a separate process with only DATABASE_URL and the label removes it, idempotently, and "all" removes strays', async () => {
  const L = fresh(), O = fresh(), a = mid(L, 1), o = mid(O, 1); await member(a.replace(/-m$/, ''), 9); await member(o.replace(/-m$/, ''), 10);
  await installInjection(h.db, { label: L, kind: 'revoke', membershipId: a }); await installInjection(h.db, { label: O, kind: 'revoke', membershipId: o });
  const tool = fileURLToPath(new URL('../../scripts/failure-injection.mjs', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [tool, ...args], { env: { PATH: process.env.PATH, DATABASE_URL: h.db.options.connectionString }, encoding: 'utf8', timeout: 60000 });
  let r = run('list', 'all'); assert.equal(r.status, 0); assert.equal(JSON.parse(r.stdout).triggers.length, 2);
  r = run('drop', L); assert.equal(r.status, 0, r.stderr); assert.deepEqual((await listInjections(h.db, L)), { triggers: [], functions: [] });
  assert.equal((await listInjections(h.db, O)).triggers.length, 1, 'only the named run was cleaned');
  r = run('drop', L); assert.equal(r.status, 0, 'a second run is a no-op');
  r = run('drop', 'all'); assert.equal(r.status, 0); assert.deepEqual(await listInjections(h.db, 'all'), { triggers: [], functions: [] });
  r = run('drop', "synthetic-0123456789'; DROP TABLE x"); assert.notEqual(r.status, 0, 'a malformed label is refused');
  assert.ok(!/postgres:\/\//.test(r.stdout + r.stderr), 'the connection string is never printed');
});

test('the local scratch form refuses any database that is not the harness scratch database', async () => {
  const pg = (await import('pg')).default; const other = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try { await assert.rejects(installInjectionLocal(other, { kind: 'revoke', membershipId: 'm1' }), /scratch test database/); } finally { await other.end(); }
});

test('the exact DDL in the approval documentation is what the code renders', async () => {
  const { readFileSync } = await import('node:fs'); const doc = readFileSync(new URL('../../docs/consolidation/FAILURE_INJECTION.md', import.meta.url), 'utf8');
  const e = Date.UTC(2026, 11, 28, 12, 0, 0), L = 'synthetic-0123456789', m = `${L}-sj2-m`, sid = 'member-session:' + 'ab'.repeat(32);
  for (const s of [...ddlFor({ label: L, kind: 'revoke', membershipId: m, expiresAt: e }), ...ddlFor({ label: L, kind: 'delete', membershipId: m, memberSessionId: sid, expiresAt: e })]) assert.ok(doc.includes(s), 'documented DDL differs from the code:\n' + s);
  for (const t of ["SET LOCAL lock_timeout = '2s'", "SET LOCAL statement_timeout = '5s'", "SET LOCAL idle_in_transaction_session_timeout = '10s'"]) assert.ok(doc.includes(t));
});

test('the runner\'s cleanup mode refuses outside the test project, with or without a label, and idles in any other mode', () => {
  const entry = fileURLToPath(new URL('../../ops/certify-runner/entrypoint.mjs', import.meta.url));
  const run = (env) => spawnSync(process.execPath, [entry], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8', timeout: 30000 });
  let r = run({ RUNNER_MODE: 'cleanup', CLEANUP_LABEL: 'all', RAILWAY_PROJECT_ID: 'other', RAILWAY_ENVIRONMENT_ID: 'ab38df72-6ef2-49ae-b06c-014efe02eabd', DATABASE_URL: 'postgres://u:p@invalid.invalid/db' });
  assert.equal(r.status, 1); assert.match(r.stdout, /CLEANUP_REFUSED/); assert.ok(!r.stdout.includes('postgres://'));
  r = run({ RUNNER_MODE: 'cleanup', CLEANUP_LABEL: 'all', RAILWAY_PROJECT_ID: '985c07e4-05ae-4f4d-80cb-3f5d58f2ff97', RAILWAY_ENVIRONMENT_ID: 'ab38df72-6ef2-49ae-b06c-014efe02eabd', DATABASE_URL: 'postgres://u:p@invalid.invalid/db' });
  assert.equal(r.status, 1, 'the Live environment id is refused'); assert.match(r.stdout, /CLEANUP_REFUSED/);
  r = run({}); assert.equal(r.status, 0); assert.match(r.stdout, /idle/);
});
