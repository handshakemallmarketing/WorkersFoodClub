// Applies packages/durability/sql/*.sql to DATABASE_URL, once each, in order. Runs before every deploy.
//   - every file is checked against MANIFEST.sha256 first; a mismatch stops everything
//   - applied files are recorded in schema_migration (name, sha256, applied_at)
//   - one session-level advisory lock, so two deploys cannot migrate at once
//   - a database that already has the schema but no schema_migration table is NOT guessed at: set
//     MIGRATE_BASELINE_THROUGH=039 (the last migration that is really applied) once to record 001..039 as done
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { poolConfig } from '../lib/pg-sql.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'packages', 'durability', 'sql');
const LOCK_KEY = 7_340_001;
const NAME = /^\d{3}_[a-z0-9_]+\.sql$/;
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

export async function plan(directory = dir) {
  const manifest = new Map((await readFile(path.join(directory, 'MANIFEST.sha256'), 'utf8')).split('\n').filter(Boolean)
    .map((line) => { const [h, n] = line.split(/\s+/); return [n, h]; }));
  const files = (await readdir(directory)).filter((f) => NAME.test(f)).sort();
  const out = [];
  for (const name of files) {
    const buf = await readFile(path.join(directory, name));
    if (manifest.get(name) !== sha(buf)) throw new Error(`MIGRATION_MANIFEST_MISMATCH ${name}`);
    out.push({ name, digest: sha(buf), text: buf.toString('utf8'), hasTransaction: /^\s*(BEGIN|START\s+TRANSACTION)\s*;/im.test(buf.toString('utf8')) });
  }
  if (out.length !== manifest.size) throw new Error('MIGRATION_MANIFEST_COUNT_MISMATCH');
  return out;
}

export async function migrate({ url = process.env.DATABASE_URL, env = process.env, log = console, directory = dir } = {}) {
  if (!url) throw new Error('DATABASE_URL_MISSING');
  const migrations = await plan(directory);
  const client = new pg.Client(poolConfig(url, env));
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    const tracked = (await client.query("SELECT to_regclass('schema_migration') AS t")).rows[0].t;
    const populated = (await client.query("SELECT to_regclass('durable_command_execution') AS t")).rows[0].t;
    let baseline = null;
    if (!tracked && populated) {
      baseline = String(env.MIGRATE_BASELINE_THROUGH || '');
      if (!/^\d{3}$/.test(baseline)) {
        throw new Error('MIGRATION_BASELINE_REQUIRED: this database already has the schema but no schema_migration record. '
          + 'Set MIGRATE_BASELINE_THROUGH to the number of the last migration that is truly applied (for example 039), deploy once, then remove it.');
      }
    }
    await client.query('CREATE TABLE IF NOT EXISTS schema_migration (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    if (baseline) {
      for (const m of migrations.filter((x) => x.name.slice(0, 3) <= baseline)) {
        await client.query('INSERT INTO schema_migration(name, sha256) VALUES ($1,$2) ON CONFLICT DO NOTHING', [m.name, m.digest]);
      }
      log.info?.(`baselined through ${baseline}`);
    }
    const done = new Map((await client.query('SELECT name, sha256 FROM schema_migration')).rows.map((r) => [r.name, r.sha256]));
    for (const [name, digest] of done) {
      const known = migrations.find((m) => m.name === name);
      if (known && known.digest !== digest) throw new Error(`MIGRATION_CHANGED_AFTER_APPLY ${name}`);
    }
    let applied = 0;
    for (const m of migrations) {
      if (done.has(m.name)) continue;
      const record = `INSERT INTO schema_migration(name, sha256) VALUES ('${m.name}','${m.digest}')`;
      // The record is written in the same transaction as the migration, so a crash can never leave
      // an applied migration unrecorded (and then replayed, which several files cannot survive).
      let statement;
      if (m.hasTransaction) {
        const commits = [...m.text.matchAll(/^[ \t]*COMMIT[ \t]*;[ \t]*$/gim)];
        if (commits.length !== 1) throw new Error(`MIGRATION_TRANSACTION_SHAPE ${m.name}: expected exactly one COMMIT;`);
        const at = commits[0].index;
        statement = `${m.text.slice(0, at)}${record};\n${m.text.slice(at)}`;
      } else {
        statement = `${m.text}\n;${record};`;
      }
      await client.query(statement);
      log.info?.(`applied ${m.name}`);
      applied += 1;
    }
    log.info?.(applied ? `${applied} migration(s) applied` : 'database is up to date');
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  migrate().then(() => process.exit(0), (error) => { console.error(error.message); process.exit(1); });
}
