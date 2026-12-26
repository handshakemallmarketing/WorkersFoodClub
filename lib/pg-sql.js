// PostgreSQL access for every /api function: a tagged-template `sql` over the standard `pg` driver.
//
// `neon` is the historical name of this factory. It is kept so call sites read as before, but it no
// longer talks to Neon: it opens a small pooled connection to whatever DATABASE_URL points at
// (Railway Postgres). Behaviour matches what the endpoints relied on:
//   sql`SELECT ${x}`                 -> Promise<row[]>  (rows are plain objects)
//   sql.transaction([sql`..`, ...])  -> Promise<row[][]> run in one BEGIN/COMMIT on one connection
//   sql('SELECT $1', [x])            -> Promise<row[]>
//   errors carry the Postgres SQLSTATE in `.code` (for example '23505')
// Queries are lazy: nothing runs until the value is awaited (or handed to sql.transaction).
import pg from 'pg';

const pools = new Map();

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|[^.]+\.railway\.internal)$/;

/** Builds pg pool options from a connection string. TLS: on for remote hosts unless sslmode=disable. */
export function poolConfig(connectionString, env = process.env) {
  const url = new URL(connectionString);
  const sslmode = url.searchParams.get('sslmode');
  url.searchParams.delete('sslmode');
  url.searchParams.delete('channel_binding');
  const useTls = sslmode ? sslmode !== 'disable' : !LOCAL_HOST.test(url.hostname);
  const strict = env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true';
  return {
    connectionString: url.toString(),
    ssl: useTls ? { rejectUnauthorized: strict } : false,
    max: Number(env.DATABASE_POOL_MAX) || 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    query_timeout: 15_000,
  };
}

function poolFor(connectionString) {
  let pool = pools.get(connectionString);
  if (!pool) {
    pool = new pg.Pool(poolConfig(connectionString));
    pool.on('error', () => {}); // an idle connection dropping must not crash the function
    pools.set(connectionString, pool);
  }
  return pool;
}

function compile(strings, values) {
  let text = strings[0];
  for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
  return { text, values };
}

function withSignal(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (v) => { signal.removeEventListener('abort', onAbort); resolve(v); },
      (e) => { signal.removeEventListener('abort', onAbort); reject(e); },
    );
  });
}

export function neon(connectionString, options = {}) {
  const signal = options?.fetchOptions?.signal;
  const pool = poolFor(connectionString);

  const lazy = (text, values) => {
    const query = {
      text,
      values,
      run: () => pool.query(text, values).then((r) => r.rows),
    };
    let started;
    query.then = (resolve, reject) => {
      started ||= signal?.aborted ? Promise.reject(signal.reason) : withSignal(query.run(), signal);
      return started.then(resolve, reject);
    };
    query.catch = (reject) => query.then(undefined, reject);
    query.finally = (fn) => query.then((v) => { fn?.(); return v; }, (e) => { fn?.(); throw e; });
    return query;
  };

  const sql = (first, ...rest) => {
    if (Array.isArray(first) && Object.hasOwn(first, 'raw')) { const q = compile(first, rest); return lazy(q.text, q.values); }
    return lazy(String(first), Array.isArray(rest[0]) ? rest[0] : []);
  };

  sql.transaction = (queries) => signal?.aborted ? Promise.reject(signal.reason) : withSignal((async () => {
    const list = typeof queries === 'function' ? queries(sql) : queries;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const out = [];
      for (const q of list) out.push((await client.query(q.text, q.values)).rows);
      await client.query('COMMIT');
      return out;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* connection already gone */ }
      throw error;
    } finally {
      client.release();
    }
  })(), signal);

  return sql;
}

/** For tests and graceful shutdown. */
export async function closePools() {
  const open = [...pools.values()];
  pools.clear();
  await Promise.all(open.map((p) => p.end()));
}
