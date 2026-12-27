// Rehearsal of tools/migrate-d1.mjs on synthetic data: dry run, apply, repeat, partial failure, drift, reconciliation, crosswalk, no authority import.
// TEST_DATABASE_URL: empty database. CANON_DATABASE_URL (optional): the main app's schema (node scripts/migrate.mjs) for the canonical lookups.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { assertScratchDatabase } from './scratch-guard.mjs';
import { synthetic } from '../tools/synthetic-d1.mjs';
import { run, TABLES } from '../tools/migrate-d1.mjs';

const URL_ = process.env.TEST_DATABASE_URL, CANON = process.env.CANON_DATABASE_URL;
let pool, canon;
const count = async (t) => (await pool.query(`SELECT count(*)::int n FROM club.${t}`)).rows[0].n;

before(async () => {
  assert.ok(URL_, 'set TEST_DATABASE_URL'); assertScratchDatabase(URL_); if (CANON) assertScratchDatabase(CANON);
  const a = new pg.Pool({ connectionString: URL_ }); await a.query('DROP SCHEMA IF EXISTS club CASCADE'); await a.end();
  const { makePool, migrate } = await import('../server.mjs');
  const p = makePool(URL_); await migrate(p); await p.end();
  pool = new pg.Pool({ connectionString: URL_ });
  if (CANON) canon = new pg.Pool({ connectionString: CANON });
});
after(async () => { await pool?.end(); await canon?.end(); });

test('dry run changes nothing', async () => {
  const r = await run({ pool, data: synthetic(), apply: false });
  assert.equal(r.mode, 'dry-run'); assert.equal(r.tables.users.inserted, 5);
  assert.equal(await count('users'), 0); assert.equal(await count('migration_run'), 0);
});

test('partial failure rolls back everything, then a clean run succeeds', async () => {
  await assert.rejects(run({ pool, data: synthetic(), apply: true, failAfter: 3 }), /injected failure/);
  assert.equal(await count('users'), 0); assert.equal(await count('items'), 0); assert.equal(await count('migration_run'), 0);
  const r = await run({ pool, data: synthetic(), apply: true });
  assert.deepEqual(r.problems, []);
  for (const t of Object.keys(TABLES)) assert.equal(await count(t), synthetic()[t].length, t);
  assert.ok(Object.values(r.content_digest).every((v) => v === 'match'));
  assert.equal(await count('migration_run'), 1);
});

test('ids, timestamps, flags and credential columns are preserved; sessions and tokens are not', async () => {
  const u = (await pool.query('SELECT * FROM club.users WHERE id=2')).rows[0];
  assert.equal(u.created_at, synthetic().users[1].created_at); assert.equal(u.pw_hash, synthetic().users[1].pw_hash); assert.equal(u.pw_salt, synthetic().users[1].pw_salt);
  assert.equal(u.pending_email, 'kofi2@example.test'); assert.equal((await pool.query('SELECT disabled FROM club.users WHERE id=7')).rows[0].disabled, 1);
  assert.equal(await count('sessions'), 0); assert.equal(await count('tokens'), 0);
  assert.equal((await pool.query("SELECT notify_announcements n FROM club.users WHERE id=3")).rows[0].n, 0);
});

test('identity sequences continue after the highest imported id', async () => {
  const id = (await pool.query("INSERT INTO club.users(name,email,pw_hash,pw_salt) VALUES('n','new@example.test','h','s') RETURNING id")).rows[0].id;
  assert.equal(id, 8);
  const ann = (await pool.query("INSERT INTO club.announcements(title,body) VALUES('t','b') RETURNING id")).rows[0].id; assert.equal(ann, 6);
  await pool.query('DELETE FROM club.users WHERE id=8'); await pool.query('DELETE FROM club.announcements WHERE id=6');
});

test('is_admin is not imported as authority; former admins wait for a deliberate grant', async () => {
  assert.equal((await pool.query('SELECT count(*)::int n FROM club.users WHERE is_admin=1')).rows[0].n, 0);
  const q = (await pool.query('SELECT account_id, state FROM club.legacy_admin_review')).rows;
  assert.deepEqual(q, [{ account_id: 1, state: 'PENDING_REVIEW' }]);
});

test('repeat run is a no-op; a later deliberate admin grant is not drift; a changed source row is drift', async () => {
  await pool.query('UPDATE club.users SET is_admin=1 WHERE id=1');
  const again = await run({ pool, data: synthetic(), apply: true });
  assert.equal(again.tables.users.inserted, 0); assert.equal(again.tables.users.already_present, 5); assert.deepEqual(again.problems, []);
  assert.equal((await pool.query('SELECT is_admin FROM club.users WHERE id=1')).rows[0].is_admin, 1, 'not reset');
  await pool.query('UPDATE club.users SET is_admin=0 WHERE id=1');
  const changed = synthetic(); changed.items[0].name = 'Renamed at source';
  await assert.rejects(run({ pool, data: changed, apply: true }), (e) => /drift in items/.test(e.message) && e.report.tables.items.drift === 1);
  assert.equal((await pool.query('SELECT name FROM club.items WHERE id=1')).rows[0].name, 'Sample item 1', 'never overwritten');
});

test('broken relationships are reported and fail the run', async () => {
  const bad = synthetic(); bad.votes.push({ item_id: 99, voter: 'u:2', ip_hash: 'h', created_at: 'x' });
  await assert.rejects(run({ pool, data: bad, apply: true }), /votes_without_item=1/);
  assert.equal(await count('votes'), 3, 'rolled back');
});

test('crosswalk without canonical data: nobody is linked, unverified emails quarantined', async () => {
  const x = (await pool.query('SELECT account_id, state FROM club.identity_crosswalk ORDER BY 1')).rows;
  assert.deepEqual(x.map((r) => r.state), ['NO_MATCH', 'NO_MATCH', 'QUARANTINED', 'NO_MATCH', 'NO_MATCH']);
  assert.equal((await pool.query('SELECT count(*)::int n FROM club.identity_crosswalk WHERE canonical_membership_id IS NOT NULL')).rows[0].n, 0);
});

test('crosswalk against the real canonical schema: unique verified match is only PROPOSED; shared contact quarantined; names never match', { skip: !CANON && 'set CANON_DATABASE_URL' }, async () => {
  await canon.query(`TRUNCATE membership_application, application_membership, application_participant CASCADE`);
  const mk = async (n, email, verified, state = 'ACTIVE') => {
    await canon.query(`INSERT INTO application_participant(participant_id,kind) VALUES($1,'PERSON')`, ['p' + n]);
    await canon.query(`INSERT INTO application_membership(membership_id,participant_id,state,established_at,eligibility_policy_version,eligibility_evidence_ids,public_member_id,ended_at) VALUES($1,$2,$3,now(),'v1',ARRAY['e'],$4,$5)`, ['m' + n, 'p' + n, state, '10000000000' + n, state === 'ENDED' ? new Date() : null]);
    await canon.query(`INSERT INTO membership_application(application_id,state,decided_at,decided_by,resulting_membership_id,full_name,email,verified_at) VALUES($1,'APPROVED',now(),$2,$3,$4,$5,$6)`, ['a' + n, 'p' + n, 'm' + n, 'Kofi Test', email, verified ? new Date() : null]);
  };
  await mk(1, 'KOFI@example.test', true);            // account 2: unique verified match (case-insensitive)
  await mk(2, 'shared@example.test', true); await mk(3, 'shared@example.test', true); // account 4: two memberships
  await mk(4, 'esi@example.test', false);            // account 3 is unverified on the club side anyway
  await mk(5, 'nobody@example.test', true, 'ENDED'); // account 7: only an ended membership
  // the club and canonical tables are in one database in production; for the test, copy the canonical rows into public of the club DB
  await pool.query(`CREATE SCHEMA IF NOT EXISTS public`);
  for (const t of ['application_participant', 'application_membership', 'membership_application']) {
    const s = (await canon.query(`SELECT * FROM ${t}`)).rows;
    await pool.query(`DROP TABLE IF EXISTS public.${t} CASCADE`);
    if (t === 'application_participant') await pool.query(`CREATE TABLE public.${t}(participant_id text primary key, kind text)`);
    if (t === 'application_membership') await pool.query(`CREATE TABLE public.${t}(membership_id text primary key, participant_id text, state text, public_member_id text)`);
    if (t === 'membership_application') await pool.query(`CREATE TABLE public.${t}(application_id text primary key, resulting_membership_id text, email text, verified_at timestamptz)`);
    for (const r of s) {
      const cols = { application_participant: ['participant_id', 'kind'], application_membership: ['membership_id', 'participant_id', 'state', 'public_member_id'], membership_application: ['application_id', 'resulting_membership_id', 'email', 'verified_at'] }[t];
      await pool.query(`INSERT INTO public.${t}(${cols}) VALUES(${cols.map((_, i) => '$' + (i + 1))})`, cols.map((c) => r[c]));
    }
  }
  const before = JSON.stringify((await canon.query('SELECT * FROM application_membership ORDER BY 1')).rows);
  const rep = await run({ pool, data: synthetic(), apply: true, canonical: true });
  const x = Object.fromEntries((await pool.query('SELECT account_id, state, canonical_membership_id m FROM club.identity_crosswalk')).rows.map((r) => [r.account_id, r]));
  assert.deepEqual([x[2].state, x[2].m], ['PROPOSED', 'm1']);
  assert.equal(x[4].state, 'QUARANTINED'); assert.equal(x[4].m, null);
  assert.equal(x[3].state, 'QUARANTINED'); assert.equal(x[7].state, 'NO_MATCH'); assert.equal(x[1].state, 'NO_MATCH', 'same name or role never links');
  assert.equal(rep.crosswalk.PROPOSED, 1);
  assert.equal(JSON.stringify((await canon.query('SELECT * FROM application_membership ORDER BY 1')).rows), before, 'canonical memberships untouched');
  await assert.rejects(pool.query(`UPDATE club.identity_crosswalk SET state='CONFIRMED' WHERE account_id=2`), /check/i, 'confirmation needs a named reviewer');
  await pool.query(`UPDATE club.identity_crosswalk SET state='CONFIRMED', reviewed_by='reviewer-1', reviewed_at=now() WHERE account_id=2`);
  await run({ pool, data: synthetic(), apply: true, canonical: true });
  assert.equal((await pool.query('SELECT state FROM club.identity_crosswalk WHERE account_id=2')).rows[0].state, 'CONFIRMED', 'a human decision survives re-runs');
});

test('report never contains emails, password material or tokens', async () => {
  const r = JSON.stringify(await run({ pool, data: synthetic(), apply: false }));
  assert.ok(!/example\.test|xxxxxxxx|yyyyyyyy|unsub-key/.test(r));
});

test('club admin grant: needs an Owner approval record, only former admins, dry run by default, audited', async () => {
  const { grant } = await import('../tools/club-admin-grant.mjs');
  await assert.rejects(grant(pool, { account: 1, approvedBy: '', approvalRef: 'x' }), /required/);
  await assert.rejects(grant(pool, { account: 2, approvedBy: 'Owner', approvalRef: 'ref-1' }), /not a Cloudflare admin/);
  await pool.query('DELETE FROM club.identity_crosswalk WHERE account_id=1');
  assert.deepEqual(await grant(pool, { account: 1, approvedBy: 'Owner', approvalRef: 'ref-1' }), { account: 1, applied: false });
  assert.equal((await pool.query('SELECT is_admin FROM club.users WHERE id=1')).rows[0].is_admin, 0, 'dry run');
  await grant(pool, { account: 1, approvedBy: 'Owner', approvalRef: 'ref-1', apply: true });
  assert.equal((await pool.query('SELECT is_admin FROM club.users WHERE id=1')).rows[0].is_admin, 1);
  assert.equal((await pool.query("SELECT detail FROM club.audit_log WHERE action='role.grant.owner_approved'")).rows[0].detail, 'ref: ref-1');
  await assert.rejects(grant(pool, { account: 1, approvedBy: 'Owner', approvalRef: 'ref-1', apply: true }), /already GRANTED/);
  assert.equal((await pool.query('SELECT count(*)::int n FROM club.users WHERE is_admin=1')).rows[0].n, 1, 'no one else');
});
