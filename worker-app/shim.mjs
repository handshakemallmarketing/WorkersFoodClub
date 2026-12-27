// Stand-ins for the Cloudflare bindings the Worker code expects: env.DB (D1), env.EMAIL, env.IMAGES (R2), env.RL_* (rate limits).
import pg from 'pg';
import { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

// COUNT(*) is bigint; expires_at / locked_until are bigint millisecond clocks. Both must be JS numbers, as in D1.
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

const UTC_TEXT = "to_char((now() at time zone 'utc')%s, 'YYYY-MM-DD HH24:MI:SS')";

/**
 * The Worker's SQL is SQLite. These are the only dialect differences it uses, rewritten one by one (anything else fails loudly in tests):
 * ? placeholders, datetime('now'[, '-N days']), and rowid on sessions.
 */
export function translateSql(sql) {
  let n = 0;
  return sql
    .replace(/\?/g, () => `$${++n}`)
    .replace(/datetime\('now'(?:\s*,\s*'-(\d+) days?')?\)/g, (_, d) => UTC_TEXT.replace('%s', d ? ` - interval '${Number(d)} days'` : ''))
    .replace(/\bs\.rowid\b/g, 's.id')
    .replace(/\bWHERE rowid=/g, 'WHERE id=');
}

// D1 reports meta.last_row_id; the Worker reads it after inserting these rows.
const RETURNS_ID = /^\s*INSERT INTO (users|items|announcements|events)\b/i;

/** D1-compatible database on Postgres: prepare(sql).bind(...).first()/all()/run(), and batch([...]) in one transaction. */
export function makeDb(pool) {
  const translate = (sql) => {
    let out = translateSql(sql);
    if (RETURNS_ID.test(out) && !/RETURNING/i.test(out)) out += ' RETURNING id';
    return out;
  };
  async function exec(client, sql, params) {
    try {
      return await client.query(translate(sql), params);
    } catch (e) {
      if (e.code === '23505') throw new Error('UNIQUE constraint failed: ' + (e.constraint || ''));
      // An id beyond the integer range matches nothing (D1 returns no row), it is not a server error.
      if (e.code === '22003') return { rows: [], rowCount: 0 };
      throw e;
    }
  }
  class Stmt {
    constructor(sql, params = []) { this.sql = sql; this.params = params; }
    bind(...params) { return new Stmt(this.sql, params); }
    async first() { const r = await exec(pool, this.sql, this.params); return r.rows[0] ?? null; }
    async all() { const r = await exec(pool, this.sql, this.params); return { results: r.rows, success: true, meta: {} }; }
    async run() {
      const r = await exec(pool, this.sql, this.params);
      return { success: true, meta: { last_row_id: r.rows[0]?.id ?? null, changes: r.rowCount } };
    }
  }
  return {
    prepare: (sql) => new Stmt(sql),
    async batch(stmts) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = [];
        for (const s of stmts) {
          const r = await exec(client, s.sql, s.params);
          out.push({ success: true, results: r.rows, meta: { changes: r.rowCount } });
        }
        await client.query('COMMIT');
        return out;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

/** Cloudflare Email Sending, over its REST API. MAIL_MODE=log prints the message instead (test copies only). */
export function makeEmail({ token, accountId, mode, fetchImpl = fetch }) {
  return {
    async send({ from, to, subject, text, html }) {
      if (mode === 'log') { console.log(`MAIL (log mode) to=${to} subject=${subject}\n${text}`); return; }
      if (!token || !accountId) throw new Error('email is not configured');
      const r = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${accountId}/email/sending/send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: `${from.name} <${from.email}>`, to, subject, text, html }),
      });
      if (!r.ok) throw new Error(`email API HTTP ${r.status}`);
    },
  };
}

/** The R2 bucket, on any S3-compatible bucket (a Railway bucket). */
export function makeImages({ bucket, endpoint, region, accessKeyId, secretAccessKey, pathStyle }) {
  if (!bucket) {
    const off = async () => { throw new Error('image storage is not configured'); };
    return { get: off, put: off, delete: off };
  }
  const s3 = new S3Client({ region: region || 'auto', endpoint, forcePathStyle: !!pathStyle, credentials: { accessKeyId, secretAccessKey } });
  return {
    async get(key) {
      try {
        const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return { body: Buffer.from(await r.Body.transformToByteArray()), httpMetadata: { contentType: r.ContentType } };
      } catch (e) {
        if (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404) return null;
        throw e;
      }
    },
    async put(key, buf, opts) {
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: Buffer.from(buf), ContentType: opts?.httpMetadata?.contentType }));
    },
    async delete(key) { await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })); },
  };
}

/** Sliding-window limiter with the Worker's `limit({key})` shape. In memory, so run a single instance. */
export function makeLimiter(limit, periodSeconds, now = () => Date.now()) {
  const hits = new Map();
  return {
    async limit({ key }) {
      const t = now(), windowMs = periodSeconds * 1000;
      const recent = (hits.get(key) || []).filter((x) => t - x < windowMs);
      if (recent.length >= limit) { hits.set(key, recent); return { success: false }; }
      recent.push(t); hits.set(key, recent);
      if (hits.size > 10000) for (const [k, v] of hits) if (!v.some((x) => t - x < windowMs)) hits.delete(k);
      return { success: true };
    },
  };
}
