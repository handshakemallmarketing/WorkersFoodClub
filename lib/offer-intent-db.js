import { createHash } from 'node:crypto';
export const sha = v => createHash('sha256').update(String(v)).digest('hex');
/** Returns an injected sql tag (tests) or a Neon one. Throws DATABASE_URL_MISSING. */
export async function openSql(options, env) {
  if (options.sql) return options.sql;
  const url = options.databaseUrl || env.DATABASE_URL;
  if (!url) throw Object.assign(new Error('DATABASE_URL_MISSING'), { code: 'DATABASE_URL_MISSING' });
  const { neon } = await import('@neondatabase/serverless');
  return neon(url, { fetchOptions: { signal: AbortSignal.timeout(5000) } });
}

/** Rate-limit key as stored: a hash, so no raw phone number or IP sits in the rate-limit table. */
export const limitKey = (bucket, value) => sha(`${bucket}:${value}`);
