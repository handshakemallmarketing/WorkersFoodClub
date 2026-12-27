#!/usr/bin/env node
// Forward-only, repeatable load of a Cloudflare D1 export into the Postgres `club` schema, plus the identity crosswalk.
//
//   node tools/migrate-d1.mjs --source export.json [--apply] [--canonical] [--expect-sha256 <hex>]       (default is a dry run: everything happens in a transaction that is rolled back)
//
// Input is JSON {users:[...], items:[...], votes:[...], announcements:[...], events:[...], audit_log:[...], login_events:[...]} : one array of row objects per D1 table.
// Policy (see docs/consolidation/MIGRATION.md):
//   * ids are preserved; rows that already exist are compared and never overwritten (a difference is reported as drift and fails the run);
//   * sessions and one-time tokens are NOT migrated: everyone signs in again, pending verify/reset links must be requested again;
//   * password hashes are carried over unchanged (same PBKDF2-SHA256 parameters, same salt column) and are never logged or reported;
//   * is_admin is imported as 0; former admins are listed in legacy_admin_review for a deliberate grant;
//   * the crosswalk only ever writes to club.identity_crosswalk. Canonical membership tables are read, never written.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

// column lists in D1 order. `secret` columns take part in the comparison hash but are never printed.
export const TABLES = {
  users: { key: ['id'], cols: ['id','name','email','party_size','notes','pw_hash','pw_salt','failed_attempts','locked_until','created_at','email_verified','is_admin','pending_email','disabled','notify_announcements','unsub_key'], identity: true },
  items: { key: ['id'], cols: ['id','name','unit','benchmark_pesewas','member_pesewas','available','sort','created_at','image_v'], identity: true },
  votes: { key: ['item_id','voter'], cols: ['item_id','voter','ip_hash','created_at'] },
  announcements: { key: ['id'], cols: ['id','title','body','published','pinned','author_email','created_at','updated_at','emailed_at'], identity: true },
  events: { key: ['id'], cols: ['id','title','starts_at','location','description','published','created_at'], identity: true },
  audit_log: { key: ['id'], cols: ['id','at','actor_id','actor_email','action','target','detail'], identity: true },
  login_events: { key: ['id'], cols: ['id','user_id','at','result','device','country','net'], identity: true },
};
const ORDER = ['users', 'items', 'votes', 'announcements', 'events', 'audit_log', 'login_events'];
const FORCED = { users: { is_admin: 0 } };
const DROPPED = ['sessions', 'tokens'];

const norm = (v) => (v === undefined ? null : v);
const digest = (rows, cols) => createHash('sha256').update(JSON.stringify(rows.map((r) => cols.map((c) => norm(r[c]))))).digest('hex');

function ident(name) { if (!/^[a-z_]+$/.test(name)) throw new Error('bad identifier ' + name); return name; }

async function loadTable(c, name, rows, report) {
  const t = TABLES[name], forced = FORCED[name] || {};
  const cols = t.cols.map(ident), key = t.key.map(ident);
  const ph = cols.map((_, i) => `$${i + 1}`).join(',');
  let inserted = 0, same = 0, drift = [];
  for (const row of rows) {
    const vals = t.cols.map((col) => (col in forced ? forced[col] : norm(row[col])));
    const keyVals = t.key.map((k) => row[k]);
    const r = await c.query(`INSERT INTO club.${name} (${cols.join(',')}) OVERRIDING SYSTEM VALUE VALUES (${ph}) ON CONFLICT (${key.join(',')}) DO NOTHING`, vals);
    if (r.rowCount === 1) { inserted++; continue; }
    const have = (await c.query(`SELECT ${cols.join(',')} FROM club.${name} WHERE ${key.map((k, i) => `${k}=$${i + 1}`).join(' AND ')}`, keyVals)).rows[0];
    // is_admin is exempt: a later deliberate grant must not look like drift
    const skip = new Set(Object.keys(forced));
    const diff = t.cols.filter((col) => !skip.has(col) && String(norm(have[col])) !== String(norm(row[col])));
    if (diff.length) drift.push({ key: keyVals.join('/'), columns: diff }); else same++;
  }
  report.tables[name] = { source_rows: rows.length, inserted, already_present: same, drift: drift.length, drift_sample: drift.slice(0, 5) };
  if (t.identity) await c.query(`SELECT setval(pg_get_serial_sequence('club.${name}','id'), GREATEST((SELECT COALESCE(MAX(id),0) FROM club.${name}), 1))`);
}

async function relationshipChecks(c) {
  const q = async (sql) => (await c.query(sql)).rows[0].n;
  return {
    votes_without_item: await q('SELECT count(*)::int n FROM club.votes v LEFT JOIN club.items i ON i.id=v.item_id WHERE i.id IS NULL'),
    login_events_without_account: await q('SELECT count(*)::int n FROM club.login_events l LEFT JOIN club.users u ON u.id=l.user_id WHERE u.id IS NULL'),
    audit_actor_missing: await q('SELECT count(*)::int n FROM club.audit_log a WHERE a.actor_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM club.users u WHERE u.id=a.actor_id)'),
    user_votes_without_account: await q("SELECT count(*)::int n FROM club.votes v WHERE v.voter LIKE 'u:%' AND NOT EXISTS (SELECT 1 FROM club.users u WHERE 'u:'||u.id=v.voter)"),
  };
}

/** Proposes (never confirms) a link from each club account to a canonical membership. Exact verified-contact match only; never by name. */
export async function proposeCrosswalk(c, { canonical }) {
  const out = { NO_MATCH: 0, PROPOSED: 0, QUARANTINED: 0, kept: 0 };
  const { rows: accounts } = await c.query(`SELECT u.id, u.email, u.email_verified, x.state AS existing FROM club.users u LEFT JOIN club.identity_crosswalk x ON x.account_id=u.id ORDER BY u.id`);
  for (const a of accounts) {
    if (a.existing === 'CONFIRMED' || a.existing === 'REJECTED') { out.kept++; continue; } // human decisions are final for this tool
    let state, membership = null, reason;
    if (!a.email_verified) { state = 'QUARANTINED'; reason = 'club email is not verified; unverified contacts are never matched'; }
    else if (!canonical) { state = 'NO_MATCH'; reason = 'canonical lookup was not run (no canonical schema supplied)'; }
    else {
      const m = (await c.query(
        `SELECT DISTINCT m.membership_id FROM public.membership_application ap JOIN public.application_membership m ON m.membership_id=ap.resulting_membership_id
          WHERE lower(ap.email)=lower($1) AND ap.verified_at IS NOT NULL AND m.state<>'ENDED'`, [a.email])).rows;
      if (m.length === 0) { state = 'NO_MATCH'; reason = 'no canonical membership came from a verified application with this email'; }
      else if (m.length > 1) { state = 'QUARANTINED'; reason = `${m.length} canonical memberships share this verified email (household or recycled contact); needs human review`; }
      else { state = 'PROPOSED'; membership = m[0].membership_id; reason = 'exactly one canonical membership came from a verified application with this email; a person must confirm'; }
    }
    await c.query(
      `INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason) VALUES($1,$2,$3,$4)
       ON CONFLICT (account_id) DO UPDATE SET state=EXCLUDED.state, canonical_membership_id=EXCLUDED.canonical_membership_id, reason=EXCLUDED.reason, proposed_at=now()
       WHERE club.identity_crosswalk.state NOT IN ('CONFIRMED','REJECTED')`,   // a decision a reviewer commits while this long transaction runs is never overwritten
      [a.id, state, membership, reason]);
    out[state]++;
  }
  return out;
}

export const sha256Of = (text) => createHash('sha256').update(text).digest('hex');

export async function run({ pool, data, apply = false, canonical = false, sourceLabel = 'd1-export', failAfter = null, sourceSha256 = null, expectSha256 = null }) {
  // provenance: when the caller supplies the checksum recorded for this export, a different file is refused before anything is read into the database
  if (expectSha256 && sourceSha256 !== expectSha256) throw new Error(`source checksum mismatch: expected ${expectSha256}, got ${sourceSha256 || 'none'}`);
  const c = await pool.connect();
  const report = { mode: apply ? 'apply' : 'dry-run', source: sourceLabel, source_sha256: sourceSha256, tables: {}, not_migrated: DROPPED.map((t) => ({ table: t, reason: 'sessions and one-time tokens are deliberately invalidated' })) };
  try {
    await c.query('BEGIN');
    const run = (await c.query(`INSERT INTO club.migration_run(source_label,mode) VALUES($1,$2) RETURNING run_id`, [sourceLabel, report.mode])).rows[0].run_id;
    let n = 0;
    for (const name of ORDER) {
      await loadTable(c, name, data[name] || [], report);
      if (failAfter && ++n === failAfter) throw new Error('injected failure after ' + name);
    }
    const adm = (data.users || []).filter((u) => u.is_admin);
    for (const u of adm) await c.query(`INSERT INTO club.legacy_admin_review(account_id) VALUES($1) ON CONFLICT DO NOTHING`, [u.id]);
    report.former_admins_awaiting_review = adm.length;
    report.relationships = await relationshipChecks(c);
    report.crosswalk = await proposeCrosswalk(c, { canonical });
    report.content_digest = {};
    for (const name of ORDER) {
      const t = TABLES[name], src = data[name] || [];
      const have = (await c.query(`SELECT ${t.cols.join(',')} FROM club.${name} WHERE (${t.key.join(',')}) IN (${src.map((_, i) => '(' + t.key.map((__, j) => `$${i * t.key.length + j + 1}`).join(',') + ')').join(',') || 'NULL'}) ORDER BY ${t.key.join(',')}`, src.flatMap((r) => t.key.map((k) => r[k])))).rows;
      const sortKey = (r) => t.key.map((k) => String(r[k]).padStart(12, '0')).join('|');
      const want = [...src].sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1)).map((r) => ({ ...r, ...(FORCED[name] || {}) }));
      const sortedHave = [...have].sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
      const skip = Object.keys(FORCED[name] || {});
      const cols = t.cols.filter((x) => !skip.includes(x));
      report.content_digest[name] = digest(sortedHave, cols) === digest(want, cols) ? 'match' : 'MISMATCH';
    }
    const problems = [
      ...Object.entries(report.tables).filter(([, v]) => v.drift).map(([k]) => `drift in ${k}`),
      ...Object.entries(report.relationships).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`),
      ...Object.entries(report.content_digest).filter(([, v]) => v !== 'match').map(([k]) => `content ${k}`),
    ];
    report.problems = problems;
    if (problems.length) throw Object.assign(new Error('reconciliation failed: ' + problems.join('; ')), { report });
    if (apply) { await c.query(`UPDATE club.migration_run SET finished_at=now(), outcome='ok', report=$2 WHERE run_id=$1`, [run, report]); await c.query('COMMIT'); }
    else await c.query('ROLLBACK');
    return report;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    e.report ??= report;
    throw e;
  } finally { c.release(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : null; };
  const source = arg('source');
  if (!source || !process.env.DATABASE_URL) { console.error('usage: DATABASE_URL=... node tools/migrate-d1.mjs --source export.json [--apply] [--canonical] [--expect-sha256 <hex>]'); process.exit(2); }
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  try {
    const text = readFileSync(source, 'utf8');
    const report = await run({ pool, data: JSON.parse(text), apply: process.argv.includes('--apply'), canonical: process.argv.includes('--canonical'), sourceLabel: source.split('/').pop(), sourceSha256: sha256Of(text), expectSha256: arg('expect-sha256') });
    console.log(JSON.stringify(report, null, 2));
  } catch (e) { console.error(e.message); if (e.report) console.error(JSON.stringify(e.report, null, 2)); process.exitCode = 1; }
  finally { await pool.end(); }
}
