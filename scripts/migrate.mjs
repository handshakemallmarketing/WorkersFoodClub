/**
 * Applies packages/durability/sql/*.sql in order, once each, and records each file's checksum.
 * Run inside Railway as the web service's pre-deploy command, so it uses the private database address.
 * Refuses to continue if an already-applied file's checksum no longer matches.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

const LOCK_KEY = 7_204_001; // arbitrary, fixed: one migrator at a time
const SAFE_NAME = /^[A-Za-z0-9_.-]+$/;

/**
 * One statement string that applies the file and records it in the same transaction, so a crash can never
 * leave a migration applied but unrecorded (and then replayed, which several files cannot survive).
 * A file without its own transaction gets the record appended and runs as one implicit transaction. A file
 * with a top-level BEGIN;/COMMIT; gets the record inserted just before its single COMMIT;.
 */
export function buildStatement(text, file, sha256) {
  if (!SAFE_NAME.test(file) || !/^[0-9a-f]{64}$/.test(sha256)) throw new Error(`MIGRATION_NAME_INVALID:${file}`);
  const record = `INSERT INTO schema_migration(filename, sha256) VALUES ('${file}','${sha256}')`;
  if (!/^[ \t]*(BEGIN|START[ \t]+TRANSACTION)[ \t]*;/im.test(text)) return `${text}\n;${record};`;
  const commits = [...text.matchAll(/^[ \t]*COMMIT[ \t]*;[ \t]*$/gim)];
  if (commits.length !== 1) throw new Error(`MIGRATION_TRANSACTION_SHAPE:${file}`);
  const at = commits[0].index;
  return `${text.slice(0, at)}${record};\n${text.slice(at)}`;
}

export async function migrate({ connectionString, directory = path.resolve('packages/durability/sql'), log = console.log }) {
  if (!connectionString) throw new Error('DATABASE_URL_MISSING');
  const files = (await readdir(directory)).filter((f) => f.endsWith('.sql')).sort();
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migration (
      filename text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const applied = new Map((await client.query('SELECT filename, sha256 FROM schema_migration')).rows.map((r) => [r.filename, r.sha256]));
    let ran = 0;
    for (const file of files) {
      const text = await readFile(path.join(directory, file), 'utf8');
      const sha256 = createHash('sha256').update(text).digest('hex');
      if (applied.has(file)) {
        if (applied.get(file) !== sha256) throw new Error(`MIGRATION_CHANGED_AFTER_APPLY:${file}`);
        continue;
      }
      try {
        await client.query(buildStatement(text, file, sha256)); // one simple-protocol call, recorded atomically
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw new Error(`MIGRATION_FAILED:${file}:${error.message}`);
      }
      ran += 1; log(`applied ${file}`);
    }
    log(ran ? `${ran} migration(s) applied` : 'database is up to date');
    return ran;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await migrate({ connectionString: process.env.DATABASE_URL }); }
  catch (error) { console.error(String(error.message).split('\n')[0]); process.exitCode = 1; }
}
