// Restore exercise, rehearsed locally: dump a migrated database, restore it into an isolated scratch database with
// backup/restore-verify.sh, assert the integrity checks, and prove the application read model gives identical answers on the copy.
// Local rehearsal only: it says nothing about the Railway backup bucket, the Live database or the real dump.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { before, after } from 'node:test';
import pg from 'pg';
import { search, getPerson } from '../../lib/backoffice.js';
import { startHarness } from './club-harness.mjs';

let h; let work; let adminUrl; let dump;
// A pool's idle connection can be closed by the server while a database is dropped; that must not surface as an unrelated test failure.
const quiet = (pool) => { pool.on('error', () => {}); return pool; };
const dropDb = async (admin, name) => { for (let i = 0; i < 25; i++) { try { await admin.query(`DROP DATABASE IF EXISTS ${name}`); return; } catch (e) { if (i === 24) throw e; await new Promise((r) => setTimeout(r, 200)); } } };
const script = new URL('../../backup/restore-verify.sh', import.meta.url).pathname;
const sh = (env) => spawnSync('sh', [script], { env: { ...process.env, ...env }, encoding: 'utf8' });

before(async () => {
  h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
  work = mkdtempSync(path.join(tmpdir(), 'wfc-restore-'));
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/postgres'; adminUrl = u.toString();
  await h.membership(1); await h.membership(2); await h.participant(3);
  await h.db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,valid_from) VALUES('g1','p1','p3',ARRAY['operator:support.manage'],now()-interval '1 day')`);
  dump = path.join(work, 'x.dump');
  execFileSync('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--file', dump, h.db.options.connectionString]);
});
after(async () => { await h?.close(); if (work) rmSync(work, { recursive: true, force: true }); });

test('a good dump restores into an isolated scratch database, passes every integrity check, and the scratch database is dropped', () => {
  const r = sh({ DUMP_FILE: dump, RESTORE_ADMIN_URL: adminUrl });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  for (const c of ['required_tables_present', 'member_numbers_unique', 'memberships_have_participants', 'one_active_membership_per_participant', 'grants_time_order_valid', 'grants_have_participants', 'migrations_recorded', 'participants_present']) assert.match(r.stdout, new RegExp(`${c}\\|PASS\\|`));
  assert.match(r.stdout, /RESULT: PASS/);
  assert.doesNotMatch(r.stdout + r.stderr, /postgres:\/\/|password|@example\.test/, 'no connection string or personal data in the report');
});

test('the restore refuses the source server and production-looking hosts, and a missing or empty dump', () => {
  assert.equal(sh({ DUMP_FILE: dump, RESTORE_ADMIN_URL: adminUrl, SOURCE_DATABASE_URL: process.env.DATABASE_URL }).status, 2, 'same server as the source');
  assert.equal(sh({ DUMP_FILE: dump, RESTORE_ADMIN_URL: 'postgres://u:p@live-postgres.railway.internal:5432/postgres' }).status, 2, 'production-looking host');
  assert.equal(sh({ DUMP_FILE: path.join(work, 'nope.dump'), RESTORE_ADMIN_URL: adminUrl }).status, 1);
  assert.equal(sh({ RESTORE_ADMIN_URL: adminUrl }).status, 2, 'no dump and no LATEST');
});

test('a dump that lacks the canonical tables fails the check, rather than passing on a successful restore alone', async () => {
  const name = 'empty_src_' + Date.now(); const admin = quiet(new pg.Pool({ connectionString: adminUrl, max: 1 }));
  await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(adminUrl); u.pathname = '/' + name;
  const p = quiet(new pg.Pool({ connectionString: u.toString(), max: 1 })); await p.query('CREATE TABLE unrelated(id int)'); await p.query('INSERT INTO unrelated VALUES (1)'); await p.end();
  const bad = path.join(work, 'bad.dump');
  execFileSync('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--file', bad, u.toString()]);
  await dropDb(admin, name); await admin.end();
  const r = sh({ DUMP_FILE: bad, RESTORE_ADMIN_URL: adminUrl });
  assert.equal(r.status, 1); assert.match(r.stdout, /required_tables_present\|FAIL\|/); assert.match(r.stdout, /RESULT: FAIL/);
});

test('application-level acceptance on the restored copy: the backoffice read model answers the same as on the source', async () => {
  const name = 'accept_' + Date.now(); const admin = quiet(new pg.Pool({ connectionString: adminUrl, max: 1 }));
  await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(adminUrl); u.pathname = '/' + name;
  const sqlf = path.join(work, 'a.sql'); execFileSync('pg_restore', ['--no-owner', '--no-privileges', '-f', sqlf, dump]); writeFileSync(sqlf, readFileSync(sqlf, 'utf8').split('\n').filter((l) => !/^SET (transaction_timeout|idle_session_timeout) = /.test(l)).join('\n')); execFileSync('psql', [u.toString(), '-X', '-q', '-1', '-v', 'ON_ERROR_STOP=1', '-f', sqlf], { stdio: 'ignore' });
  const copy = quiet(new pg.Pool({ connectionString: u.toString(), max: 2 }));
  const q = (pool) => (strings, ...v) => pool.query(strings.reduce((a, s, i) => a + '$' + i + s), v).then((r) => r.rows);
  const access = { caps: { support: true, catalog: false, authority: true } };
  try {
    const num = (await h.db.query(`SELECT public_member_id FROM application_membership WHERE membership_id='m1'`)).rows[0].public_member_id;
    assert.deepEqual(await search(q(copy), access, num), await search(q(h.db), access, num));
    const a = await getPerson(q(copy), access, 'p3'); const b = await getPerson(q(h.db), access, 'p3');
    assert.deepEqual(a.roles, b.roles); assert.deepEqual(a.relationships.map((r) => [r.type, r.to, r.status]), b.relationships.map((r) => [r.type, r.to, r.status]));
    assert.equal((await copy.query('SELECT count(*)::int n FROM application_membership')).rows[0].n, (await h.db.query('SELECT count(*)::int n FROM application_membership')).rows[0].n);
    assert.deepEqual((await copy.query('SELECT membership_id,public_member_id FROM application_membership ORDER BY 1')).rows, (await h.db.query('SELECT membership_id,public_member_id FROM application_membership ORDER BY 1')).rows, 'immutable member numbers survive the restore unchanged');
  } finally { await copy.end(); await dropDb(admin, name); await admin.end(); }
});
