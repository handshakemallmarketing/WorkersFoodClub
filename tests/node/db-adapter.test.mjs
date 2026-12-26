import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQuery, neon, closeAll } from '@wfc/db';

test('tagged templates become numbered parameters, never inlined values', () => {
  const tag = (s, ...v) => buildQuery(s, v);
  const hostile = "x'; DROP TABLE t; --";
  const q = tag`SELECT * FROM t WHERE a = ${hostile} AND b = ${2} LIMIT 1`;
  assert.equal(q.text, 'SELECT * FROM t WHERE a = $1 AND b = $2 LIMIT 1');
  assert.deepEqual(q.values, [hostile, 2]);
});

test('a missing connection string and a plain function call are refused', () => {
  assert.throws(() => neon(''), /DATABASE_URL_MISSING/);
  assert.throws(() => neon('postgresql://u@localhost/none')('SELECT 1'), /tagged template/);
});

// The next tests need a real database: set TEST_DATABASE_URL to a throwaway Postgres.
const url = process.env.TEST_DATABASE_URL;
const live = { skip: url ? false : 'TEST_DATABASE_URL not set' };

test('rows come back as an array of objects, lazily', live, async () => {
  const sql = neon(url);
  const pending = sql`SELECT ${7}::int AS n, ${'a'}::text AS s`;
  assert.deepEqual(await pending, [{ n: 7, s: 'a' }]);
});

test('transaction returns one row array per query and commits together', live, async () => {
  const sql = neon(url);
  await sql`CREATE TEMP TABLE IF NOT EXISTS adapter_t(id int)`.catch(() => {});
  await sql`DROP TABLE IF EXISTS adapter_tx`;
  await sql`CREATE TABLE adapter_tx(id int primary key)`;
  const [ins, sel] = await sql.transaction([sql`INSERT INTO adapter_tx VALUES (${1}) RETURNING id`, sql`SELECT count(*)::int AS n FROM adapter_tx`]);
  assert.deepEqual(ins, [{ id: 1 }]);
  assert.deepEqual(sel, [{ n: 1 }]);
  await sql`DROP TABLE adapter_tx`;
});

test('a failing statement rolls the whole transaction back', live, async () => {
  const sql = neon(url);
  await sql`DROP TABLE IF EXISTS adapter_rb`;
  await sql`CREATE TABLE adapter_rb(id int primary key)`;
  await assert.rejects(sql.transaction([sql`INSERT INTO adapter_rb VALUES (${1})`, sql`INSERT INTO adapter_rb VALUES (${1})`]));
  assert.deepEqual(await sql`SELECT count(*)::int AS n FROM adapter_rb`, [{ n: 0 }]);
  await sql`DROP TABLE adapter_rb`;
});

test.after(closeAll);
