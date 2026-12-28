// Row-scoped failure injection for the hosted logout failure/retry cases, and its cleanup.
//
// Safety properties (each is tested in tests/node/failure-injection.test.mjs):
//  * Scope: a trigger fires only for ONE synthetic membership of ONE run (`synthetic-<10 hex>-sj<n>-m`); the trigger's WHEN clause and the function
//    body both check it. Any other row, including every non-synthetic row, is never affected.
//  * Self-disarming: the function does nothing once its expiry time (default 10 minutes after install) has passed, even if nobody cleans up.
//  * Bounded waits: every DDL transaction sets lock_timeout, statement_timeout and idle_in_transaction_session_timeout, so the installer and the
//    cleanup can never queue behind (or block) a long transaction for more than a couple of seconds; failures roll back completely.
//  * Independent cleanup: `dropInjections` needs only a database connection and a label (or "all"), no state from the runner that installed them.
//    It is idempotent and verifies that nothing remains. `ops/certify-runner` runs it with RUNNER_MODE=cleanup.
import pg from 'pg';

export const LABEL_RE = /^synthetic-[0-9a-f]{10}$/;
const MEMBERSHIP_RE = /^synthetic-[0-9a-f]{10}-sj[1-6]-m$/;
const SESSION_RE = /^member-session:[0-9a-f]{64}$/;
export const TIMEOUTS = Object.freeze({ lock: '2s', statement: '5s', idle: '10s' });
export const DEFAULT_TTL_MS = 10 * 60 * 1000;
const KINDS = { revoke: { table: 'public.member_session', event: 'UPDATE' }, delete: { table: 'club.sessions', event: 'DELETE' } };
const hexOf = (label) => { if (!LABEL_RE.test(String(label))) throw new Error('failure injection refuses a label that is not a generated synthetic run label'); return label.slice('synthetic-'.length); };
export const names = (label, kind) => { const h = hexOf(label); return { fn: `wfc_inject_${h}_${kind}_fn`, trg: `wfc_inject_${h}_${kind}_trg` }; };

/** The exact statements, in order. Rendered text is what the approval package shows. */
export function ddlFor({ label, kind, membershipId, memberSessionId, expiresAt }) {
  if (!KINDS[kind]) throw new Error('unknown injection kind');
  if (!MEMBERSHIP_RE.test(membershipId) || !membershipId.startsWith(label + '-')) throw new Error('membership is not one of this run\'s synthetic members');
  const { table, event } = KINDS[kind]; const { fn, trg } = names(label, kind); const exp = new Date(expiresAt).toISOString();
  if (kind === 'revoke') return [
`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF now() < '${exp}'::timestamptz AND OLD.membership_id = '${membershipId}' THEN
    RAISE EXCEPTION 'injected logout failure (${label})';
  END IF;
  RETURN NEW;
END $fn$`,
`CREATE TRIGGER ${trg} BEFORE UPDATE ON ${table} FOR EACH ROW WHEN (OLD.membership_id = '${membershipId}') EXECUTE FUNCTION public.${fn}()`];
  if (!SESSION_RE.test(memberSessionId || '')) throw new Error('delete injection needs the exact member session id');
  return [
`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF now() < '${exp}'::timestamptz AND EXISTS (SELECT 1 FROM public.member_session ms WHERE ms.session_id = OLD.member_session_id AND ms.membership_id = '${membershipId}') THEN
    RAISE EXCEPTION 'injected logout failure (${label})';
  END IF;
  RETURN OLD;
END $fn$`,
`CREATE TRIGGER ${trg} BEFORE DELETE ON ${table} FOR EACH ROW WHEN (OLD.member_session_id = '${memberSessionId}') EXECUTE FUNCTION public.${fn}()`];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function boundedTx(db, work, { attempts = 3 } = {}) {
  let last;
  for (let i = 0; i < attempts; i++) {
    const c = await db.connect();
    try {
      await c.query('BEGIN');
      await c.query(`SET LOCAL lock_timeout = '${TIMEOUTS.lock}'`); await c.query(`SET LOCAL statement_timeout = '${TIMEOUTS.statement}'`); await c.query(`SET LOCAL idle_in_transaction_session_timeout = '${TIMEOUTS.idle}'`);
      const out = await work(c); await c.query('COMMIT'); return out;
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); last = e; if (!['55P03', '57014'].includes(e.code)) break; await sleep(400 * (i + 1)); }
    finally { c.release(); }
  }
  throw last;
}

/** Installs one injection. The synthetic membership must already exist (it is seeded by this run) and, outside the local scratch harness, must carry the label. */
export async function installInjection(db, { label, kind, membershipId, memberSessionId, ttlMs = DEFAULT_TTL_MS, now = Date.now() }) {
  hexOf(label);
  return boundedTx(db, async (c) => {
    const exists = (await c.query('SELECT 1 FROM public.application_membership WHERE membership_id = $1', [membershipId])).rowCount;
    if (!exists) throw new Error('the synthetic membership does not exist');
    const stmts = ddlFor({ label, kind, membershipId, memberSessionId, expiresAt: now + ttlMs });
    for (const s of stmts) await c.query(s);
    return { statements: stmts, expiresAt: new Date(now + ttlMs).toISOString() };
  });
}

/** Local scratch harness only: the membership ids there are `m<n>`, not synthetic labels. The database name must be the harness's own. */
export async function installInjectionLocal(db, { kind, membershipId, memberSessionId, ttlMs = DEFAULT_TTL_MS }) {
  const dbname = (await db.query('SELECT current_database() d')).rows[0].d;
  if (!/^club_h_test_[0-9a-f]{8}$/.test(dbname)) throw new Error('the local injection form only works in the scratch test database');
  const label = 'synthetic-0000000000'; const { table, event } = KINDS[kind]; const { fn, trg } = names(label, kind); const exp = new Date(Date.now() + ttlMs).toISOString();
  const cond = kind === 'revoke' ? `OLD.membership_id = '${membershipId}'` : `OLD.member_session_id = '${memberSessionId}'`;
  const guard = kind === 'revoke' ? cond : `EXISTS (SELECT 1 FROM public.member_session ms WHERE ms.session_id = OLD.member_session_id AND ms.membership_id = '${membershipId}')`;
  return boundedTx(db, async (c) => {
    await c.query(`CREATE OR REPLACE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $fn$ BEGIN IF now() < '${exp}'::timestamptz AND ${guard} THEN RAISE EXCEPTION 'injected logout failure (local)'; END IF; RETURN ${kind === 'revoke' ? 'NEW' : 'OLD'}; END $fn$`);
    await c.query(`CREATE TRIGGER ${trg} BEFORE ${event} ON ${table} FOR EACH ROW WHEN (${cond}) EXECUTE FUNCTION public.${fn}()`);
  });
}

/** What is installed, read-only: [{ table, trigger, fn }]. `label` is a run label or "all". */
export async function listInjections(db, label = 'all') {
  const like = label === 'all' ? 'wfc\\_inject\\_%' : `wfc\\_inject\\_${hexOf(label)}\\_%`;
  const t = (await db.query(`SELECT c.oid::regclass::text AS tbl, g.tgname FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE NOT g.tgisinternal AND g.tgname LIKE $1`, [like])).rows;
  const f = (await db.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname LIKE $1`, [like])).rows;
  return { triggers: t, functions: f.map((r) => r.proname) };
}

/** Drops every injection of a run (or all `wfc_inject_*` objects). Idempotent, bounded, verifying. Needs nothing but a connection. */
export async function dropInjections(db, label = 'all') {
  const dropped = await boundedTx(db, async (c) => {
    const cur = await listInjections(c, label); const out = [];
    for (const t of cur.triggers) { if (!/^wfc_inject_[0-9a-f]{10}_(revoke|delete)_trg$/.test(t.tgname)) continue; await c.query(`DROP TRIGGER IF EXISTS ${t.tgname} ON ${t.tbl}`); out.push(t.tgname); }
    for (const f of cur.functions) { if (!/^wfc_inject_[0-9a-f]{10}_(revoke|delete)_fn$/.test(f)) continue; await c.query(`DROP FUNCTION IF EXISTS public.${f}()`); out.push(f); }
    return out;
  }, { attempts: 4 });
  const left = await listInjections(db, label);
  if (left.triggers.length || left.functions.length) throw new Error(`injection cleanup incomplete: ${JSON.stringify(left)}`);
  return { dropped, remaining: 0 };
}

// CLI: node scripts/failure-injection.mjs list|drop <label|all>   (DATABASE_URL in the environment; never prints it)
if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, label = 'all'] = process.argv.slice(2);
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  try {
    if (cmd === 'list') console.log(JSON.stringify(await listInjections(db, label)));
    else if (cmd === 'drop') console.log(JSON.stringify(await dropInjections(db, label)));
    else { console.error('usage: failure-injection.mjs list|drop <synthetic-label|all>'); process.exitCode = 2; }
  } catch (e) { console.error('failure injection tool:', e.message); process.exitCode = 1; } finally { await db.end(); }
}
