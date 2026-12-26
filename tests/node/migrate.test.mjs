import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { migrate, plan } from '../../scripts/migrate.mjs';

const sqlDir = new URL('../../packages/durability/sql/', import.meta.url).pathname;
const quiet = { info() {}, warn() {}, error() {} };

test('the plan covers every migration file and matches the manifest', async () => {
  const files = await plan(sqlDir);
  assert.equal(files.length, fs.readdirSync(sqlDir).filter((f) => f.endsWith('.sql')).length);
  assert.equal(files[0].name.slice(0, 3), '001');
});

test('a changed or extra migration stops the run before touching the database', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  for (const f of fs.readdirSync(sqlDir)) fs.copyFileSync(path.join(sqlDir, f), path.join(tmp, f));
  fs.appendFileSync(path.join(tmp, '001_durable_command_execution.sql'), '\n-- tampered\n');
  await assert.rejects(plan(tmp), /MIGRATION_MANIFEST_MISMATCH 001_/);
  fs.copyFileSync(path.join(sqlDir, '001_durable_command_execution.sql'), path.join(tmp, '001_durable_command_execution.sql'));
  fs.writeFileSync(path.join(tmp, '999_extra.sql'), 'SELECT 1;');
  await assert.rejects(plan(tmp), /MIGRATION_MANIFEST_MISMATCH 999_extra/);
  await assert.rejects(migrate({ url: '', directory: sqlDir }), /DATABASE_URL_MISSING/);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('transaction detection ignores PL/pgSQL BEGIN and records inside the migration transaction', async () => {
  const files = await plan(sqlDir);
  const byNumber = (n) => files.find((f) => f.name.startsWith(n));
  assert.equal(byNumber('027').hasTransaction, false, '027 only has PL/pgSQL blocks');
  for (const n of ['012_membership', '013', '037', '038', '039']) assert.equal(byNumber(n).hasTransaction, true, n);
});

const URL_ = process.env.PG_SQL_TEST_URL;
const live = URL_ ? test : test.skip;
live('against a real database: fresh run, repeat run, baseline rule', async () => {
  const admin = new pg.Client({ connectionString: URL_ });
  await admin.connect();
  const name = `migrate_test_${process.pid}`;
  await admin.query(`DROP DATABASE IF EXISTS ${name}`); await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(URL_); u.pathname = `/${name}`;
  const url = u.toString();
  const env = { DATABASE_SSL_REJECT_UNAUTHORIZED: '' };
  try {
    const total = (await plan(sqlDir)).length;
    assert.equal(await migrate({ url, env, log: quiet }), total, 'a fresh database gets everything');
    assert.equal(await migrate({ url, env, log: quiet }), 0, 'a second run applies nothing');
    const db = new pg.Client({ connectionString: url }); db.on('error', () => {}); await db.connect();
    assert.equal((await db.query('SELECT count(*)::int AS n FROM schema_migration')).rows[0].n, total);
    await db.query('DROP TABLE schema_migration');
    await assert.rejects(migrate({ url, env, log: quiet }), /MIGRATION_BASELINE_REQUIRED/);
    assert.equal(await migrate({ url, env: { ...env, MIGRATE_BASELINE_THROUGH: '039' }, log: quiet }), 1, 'baseline 039 then applies only 040');
    await db.query("UPDATE schema_migration SET sha256 = repeat('0',64) WHERE name LIKE '005_%'");
    await assert.rejects(migrate({ url, env, log: quiet }), /MIGRATION_CHANGED_AFTER_APPLY 005_/);
    await db.end();
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await admin.end();
  }
});
