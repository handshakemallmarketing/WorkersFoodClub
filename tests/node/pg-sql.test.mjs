import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { neon, poolConfig, closePools } from '../../lib/pg-sql.js';

const URL_ = process.env.PG_SQL_TEST_URL;

test('poolConfig: remote hosts use TLS without certificate pinning, local hosts do not', () => {
  assert.deepEqual(poolConfig('postgresql://u:p@roundhouse.proxy.rlwy.net:1234/railway').ssl, { rejectUnauthorized: false });
  assert.equal(poolConfig('postgresql://u:p@localhost:5432/x').ssl, false);
  assert.equal(poolConfig('postgresql://u:p@pg.railway.internal:5432/x').ssl, false);
  assert.equal(poolConfig('postgresql://u:p@db.example.com/x?sslmode=disable').ssl, false);
  assert.deepEqual(poolConfig('postgresql://u:p@db.example.com/x?sslmode=require').ssl, { rejectUnauthorized: false });
  assert.deepEqual(poolConfig('postgresql://u:p@db.example.com/x', { DATABASE_SSL_REJECT_UNAUTHORIZED: 'true' }).ssl, { rejectUnauthorized: true });
});

test('poolConfig: sslmode and channel_binding are removed so they cannot override the ssl option', () => {
  const c = poolConfig('postgresql://u:p@db.example.com/x?sslmode=require&channel_binding=require&application_name=a');
  assert.ok(!c.connectionString.includes('sslmode') && !c.connectionString.includes('channel_binding'));
  assert.ok(c.connectionString.includes('application_name=a'));
});

test('no import of the Neon driver remains in api/ or lib/', async () => {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync('git', ['grep', '-l', '@neondatabase', '--', 'api', 'lib', 'public', 'vercel.json', 'package.json'], { encoding: 'utf8' });
  const out = r.stdout.trim().split('\n').filter(Boolean);
  assert.deepEqual(out, []);
});

const live = URL_ ? test : test.skip;
live('against a real database: tag, parameters, rows, errors, transactions', async () => {
  const sql = neon(URL_, { fetchOptions: { signal: AbortSignal.timeout(5000) } });
  await sql`DROP TABLE IF EXISTS pg_sql_t`;
  await sql`CREATE TABLE pg_sql_t (id text PRIMARY KEY, n numeric, big bigint, at timestamptz, j jsonb)`;
  const ins = await sql`INSERT INTO pg_sql_t VALUES (${'a'}, ${'1.50'}, ${'9007199254740993'}, ${'2026-12-26T10:00:00Z'}, ${JSON.stringify({ k: 1 })}::jsonb) RETURNING id`;
  assert.deepEqual(ins, [{ id: 'a' }]);
  const [row] = await sql`SELECT * FROM pg_sql_t WHERE id = ${'a'}`;
  assert.equal(row.n, '1.50'); assert.equal(row.big, '9007199254740993'); assert.deepEqual(row.j, { k: 1 });
  assert.equal(new Date(row.at).toISOString(), '2026-12-26T10:00:00.000Z');
  assert.deepEqual(await sql`SELECT 1 AS x WHERE false`, []);
  assert.deepEqual(await sql('SELECT $1::int AS v', [7]), [{ v: 7 }]);
  await assert.rejects(sql`INSERT INTO pg_sql_t(id) VALUES (${'a'})`, (e) => e.code === '23505');
  // queries are lazy: not run until awaited
  const lazy = sql`INSERT INTO pg_sql_t(id) VALUES (${'never'})`;
  assert.deepEqual(await sql`SELECT id FROM pg_sql_t WHERE id = 'never'`, []);
  void lazy;
  const res = await sql.transaction([
    sql`INSERT INTO pg_sql_t(id) VALUES (${'t1'}) RETURNING id`,
    sql`SELECT count(*)::int AS c FROM pg_sql_t`,
  ]);
  assert.deepEqual(res, [[{ id: 't1' }], [{ c: 2 }]]);
  await assert.rejects(sql.transaction([
    sql`INSERT INTO pg_sql_t(id) VALUES (${'t2'})`,
    sql`INSERT INTO pg_sql_t(id) VALUES (${'a'})`,
  ]), (e) => e.code === '23505');
  assert.deepEqual(await sql`SELECT id FROM pg_sql_t WHERE id = 't2'`, [], 'failed transaction rolled back');
  // a timestamp with microseconds comes back as a Date (milliseconds); the activation-style predicate must still match it
  await sql`INSERT INTO pg_sql_t(id, at) VALUES (${'us'}, ${'2026-12-26T10:00:00.123456Z'})`;
  const [us] = await sql`SELECT at FROM pg_sql_t WHERE id = ${'us'}`;
  const hit = await sql`SELECT id FROM pg_sql_t WHERE id = ${'us'} AND at BETWEEN (${us.at}::timestamptz - interval '1 millisecond') AND (${us.at}::timestamptz + interval '1 millisecond')`;
  assert.deepEqual(hit, [{ id: 'us' }]);
  const miss = await sql`SELECT id FROM pg_sql_t WHERE id = ${'us'} AND at = ${us.at}`;
  assert.deepEqual(miss, [], 'exact equality on the Date does lose the microseconds (why the predicate uses a window)');
  // an already-expired signal sends nothing
  const dead = AbortSignal.abort(new Error('DEADLINE'));
  await assert.rejects(neon(URL_, { fetchOptions: { signal: dead } })`INSERT INTO pg_sql_t(id) VALUES (${'late'})`, /DEADLINE/);
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(await sql`SELECT id FROM pg_sql_t WHERE id = 'late'`, []);
  await sql`DROP TABLE pg_sql_t`;
  await closePools();
});

test('an expired request signal dispatches no query and no transaction', async () => {
  const origQuery = pg.Pool.prototype.query, origConnect = pg.Pool.prototype.connect;
  let dispatched = 0;
  pg.Pool.prototype.query = function () { dispatched += 1; return Promise.resolve({ rows: [] }); };
  pg.Pool.prototype.connect = function () { dispatched += 1; return Promise.reject(new Error('connect')); };
  try {
    const controller = new AbortController();
    controller.abort(new Error('DEADLINE'));
    const sql = neon('postgresql://u@127.0.0.1:1/x?sslmode=disable', { fetchOptions: { signal: controller.signal } });
    await assert.rejects(sql`INSERT INTO t VALUES (${1})`, /DEADLINE/);
    await assert.rejects(sql.transaction([sql`INSERT INTO t VALUES (${1})`]), /DEADLINE/);
    assert.equal(dispatched, 0);
    const fresh = neon('postgresql://u@127.0.0.1:1/x?sslmode=disable');
    assert.deepEqual(await fresh`SELECT 1`, []);
    assert.equal(dispatched, 1, 'without an aborted signal the query is sent');
  } finally { pg.Pool.prototype.query = origQuery; pg.Pool.prototype.connect = origConnect; await closePools(); }
});
