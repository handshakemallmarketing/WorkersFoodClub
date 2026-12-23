/**
 * Drop-in for the part of `@neondatabase/serverless` this app uses, on a normal Postgres (Railway).
 *   const sql = neon(connectionString);
 *   const rows = await sql`SELECT * FROM t WHERE id = ${id}`;      // array of row objects
 *   const results = await sql.transaction([sql`...`, sql`...`]);   // one transaction, array of row arrays
 * Queries are lazy, like Neon's: nothing runs until awaited or passed to `transaction`.
 */
import pg from 'pg';

const pools = new Map();

function poolFor(connectionString) {
  let pool = pools.get(connectionString);
  if (!pool) {
    pool = new pg.Pool({
      connectionString,
      max: Number(process.env.DATABASE_POOL_MAX) || 10,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      query_timeout: 15_000,
    });
    // An idle client dropping must not crash the process.
    pool.on('error', (error) => console.error('database pool error', { code: error?.code, message: error?.message }));
    pools.set(connectionString, pool);
  }
  return pool;
}

export function buildQuery(strings, values) {
  let text = strings[0];
  for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
  return { text, values };
}

/** `connectionString` and the options argument match Neon's call shape; options are accepted and ignored. */
export function neon(connectionString, _options) {
  if (!connectionString) throw new Error('DATABASE_URL_MISSING');
  const pool = poolFor(connectionString);

  function sql(strings, ...values) {
    if (!Array.isArray(strings) || !('raw' in strings)) throw new TypeError('sql must be used as a tagged template');
    const query = buildQuery(strings, values);
    return {
      query,
      then: (resolve, reject) => pool.query(query).then((r) => r.rows).then(resolve, reject),
      catch(reject) { return this.then(undefined, reject); },
    };
  }

  sql.transaction = async (queries) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const results = [];
      for (const q of queries) {
        if (!q?.query) throw new TypeError('transaction expects queries built with sql``');
        results.push((await client.query(q.query)).rows);
      }
      await client.query('COMMIT');
      return results;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  };

  return sql;
}

export async function closeAll() {
  await Promise.all([...pools.values()].map((p) => p.end()));
  pools.clear();
}
