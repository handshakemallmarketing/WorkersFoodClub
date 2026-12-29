// Row-scoped failure injection for the hosted logout failure/retry cases, and its cleanup.
//
// Safety properties (each is tested in tests/node/failure-injection.test.mjs):
//  * Scope: a trigger fires only for ONE synthetic membership of ONE run (`synthetic-<10 hex>-sj<n>-m`); the trigger's WHEN clause and the function
//    body both check it. Any other row, including every non-synthetic row, is never affected.
//  * Self-disarming on the WALL CLOCK: the function compares clock_timestamp() (the real time of each row operation) with its expiry. now() would be fixed at
//    the start of the transaction and could never expire inside a long one. After the expiry (default 10 minutes after install) the trigger does nothing.
//  * Exclusive: injections are installed only while the single certification run lock (pg advisory lock RUN_LOCK_KEY, held by the certifier for its whole run
//    and released by PostgreSQL when its connection dies) is held by another session, and only when no other run's injection exists.
//  * Bounded waits: every DDL transaction sets lock_timeout, statement_timeout and idle_in_transaction_session_timeout. The longest a call can take is
//    MAX_WAIT_MS (attempts x lock_timeout plus the backoff); a failure rolls back completely.
//  * Independent, exact cleanup: `dropInjections(db, <exact label>, { requireRunDead })` removes only that run's objects. With requireRunDead (runner cleanup mode
//    and the CLI) it first takes the run lock itself, which proves the certification that installed them is no longer running. There is no "all" form in
//    ordinary cleanup; `dropStrays` exists for an owner who has confirmed no run exists, and refuses while any run lock is held.
import pg from 'pg';

/** The certification run lock (shared with scripts/certify-hosted.mjs). Session-level, so it disappears with the connection that holds it. */
export const RUN_LOCK_KEY = 7204099;

export const LABEL_RE = /^synthetic-[0-9a-f]{10}$/;
const MEMBERSHIP_RE = /^synthetic-[0-9a-f]{10}-sj(?:[1-9]|1[01])-m$/;
const SESSION_RE = /^member-session:[0-9a-f]{64}$/;
export const TIMEOUTS = Object.freeze({ lock: '2s', statement: '5s', idle: '10s' });
export const DEFAULT_TTL_MS = 10 * 60 * 1000;
export const ATTEMPTS = Object.freeze({ install: 3, cleanup: 4 }); const BACKOFF_MS = (i) => 400 * (i + 1);
/** Upper bound, excluding connection setup and the 5 s statement cap on the final attempt: attempts x lock_timeout + the sleeps between attempts. */
export const MAX_WAIT_MS = Object.freeze({ install: ATTEMPTS.install * 2000 + [0, 1].reduce((a, i) => a + BACKOFF_MS(i), 0), cleanup: ATTEMPTS.cleanup * 2000 + [0, 1, 2].reduce((a, i) => a + BACKOFF_MS(i), 0) });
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
  IF clock_timestamp() < '${exp}'::timestamptz AND OLD.membership_id = '${membershipId}' THEN
    RAISE EXCEPTION 'injected logout failure (${label})';
  END IF;
  RETURN NEW;
END $fn$`,
`CREATE TRIGGER ${trg} BEFORE UPDATE ON ${table} FOR EACH ROW WHEN (OLD.membership_id = '${membershipId}') EXECUTE FUNCTION public.${fn}()`];
  if (!SESSION_RE.test(memberSessionId || '')) throw new Error('delete injection needs the exact member session id');
  return [
`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF clock_timestamp() < '${exp}'::timestamptz AND EXISTS (SELECT 1 FROM public.member_session ms WHERE ms.session_id = OLD.member_session_id AND ms.membership_id = '${membershipId}') THEN
    RAISE EXCEPTION 'injected logout failure (${label})';
  END IF;
  RETURN OLD;
END $fn$`,
`CREATE TRIGGER ${trg} BEFORE DELETE ON ${table} FOR EACH ROW WHEN (OLD.member_session_id = '${memberSessionId}') EXECUTE FUNCTION public.${fn}()`];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function boundedTx(db, work, { attempts = 3, sleep: nap = sleep } = {}) {
  let last;
  for (let i = 0; i < attempts; i++) {
    const c = await db.connect();
    try {
      await c.query('BEGIN');
      await c.query(`SET LOCAL lock_timeout = '${TIMEOUTS.lock}'`); await c.query(`SET LOCAL statement_timeout = '${TIMEOUTS.statement}'`); await c.query(`SET LOCAL idle_in_transaction_session_timeout = '${TIMEOUTS.idle}'`);
      const out = await work(c); await c.query('COMMIT'); return out;
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); last = e; if (!['55P03', '57014'].includes(e.code)) break; await nap(BACKOFF_MS(i)); }
    finally { c.release(); }
  }
  throw last;
}

/** Installs one injection. The synthetic membership must already exist (it is seeded by this run) and, outside the local scratch harness, must carry the label. */
export async function installInjection(db, { label, kind, membershipId, memberSessionId, ttlMs = DEFAULT_TTL_MS, now = Date.now() }) {
  hexOf(label);
  return boundedTx(db, async (c) => {
    await assertRunLockHeldByAnother(c); await assertNoOtherRun(c, label);
    const exists = (await c.query('SELECT 1 FROM public.application_membership WHERE membership_id = $1', [membershipId])).rowCount;
    if (!exists) throw new Error('the synthetic membership does not exist');
    const stmts = ddlFor({ label, kind, membershipId, memberSessionId, expiresAt: now + ttlMs });
    for (const s of stmts) await c.query(s);
    return { statements: stmts, expiresAt: new Date(now + ttlMs).toISOString() };
  });
}

/** True when some OTHER session holds the certification run lock, i.e. a certification is running and this process is one of its children. */
async function assertRunLockHeldByAnother(c) {
  const held = (await c.query(`SELECT count(*)::int n FROM pg_locks WHERE locktype = 'advisory' AND granted AND classid = 0 AND objid = $1 AND objsubid = 1 AND pid <> pg_backend_pid()`, [RUN_LOCK_KEY])).rows[0].n;
  if (!held) throw Object.assign(new Error('no certification run holds the run lock; refusing to install failure injection'), { code: 'RUN_NOT_EXCLUSIVE' });
}
async function assertNoOtherRun(c, label) {
  const other = (await listInjections(c, 'all')); const mine = `wfc_inject_${hexOf(label)}_`;
  const foreign = [...other.triggers.map((t) => t.tgname), ...other.functions].filter((n) => !n.startsWith(mine));
  if (foreign.length) throw Object.assign(new Error('another run\'s failure injection exists; refusing to install a second one'), { code: 'COMPETING_INJECTION' });
}

/** Local scratch harness only: the membership ids there are `m<n>`, not synthetic labels. The database name must be the harness's own. */
export async function installInjectionLocal(db, { kind, membershipId, memberSessionId, ttlMs = DEFAULT_TTL_MS }) {
  const dbname = (await db.query('SELECT current_database() d')).rows[0].d;
  if (!/^club_h_test_[0-9a-f]{8}$/.test(dbname)) throw new Error('the local injection form only works in the scratch test database');
  const label = 'synthetic-0000000000'; const { table, event } = KINDS[kind]; const { fn, trg } = names(label, kind); const exp = new Date(Date.now() + ttlMs).toISOString();
  const cond = kind === 'revoke' ? `OLD.membership_id = '${membershipId}'` : `OLD.member_session_id = '${memberSessionId}'`;
  const guard = kind === 'revoke' ? cond : `EXISTS (SELECT 1 FROM public.member_session ms WHERE ms.session_id = OLD.member_session_id AND ms.membership_id = '${membershipId}')`;
  return boundedTx(db, async (c) => {
    await c.query(`CREATE OR REPLACE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $fn$ BEGIN IF clock_timestamp() < '${exp}'::timestamptz AND ${guard} THEN RAISE EXCEPTION 'injected logout failure (local)'; END IF; RETURN ${kind === 'revoke' ? 'NEW' : 'OLD'}; END $fn$`);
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

/** Takes the run lock for the duration of `fn`; refuses when a certification is running (the lock is held). A dead run's lock is released by PostgreSQL itself. */
async function whileRunDead(db, fn) {
  const c = await db.connect();
  try {
    if (!(await c.query('SELECT pg_try_advisory_lock($1) AS g', [RUN_LOCK_KEY])).rows[0].g) throw Object.assign(new Error('a certification run is still active (its run lock is held); refusing to clean up under it'), { code: 'RUN_STILL_ACTIVE' });
    try { return await fn(); } finally { await c.query('SELECT pg_advisory_unlock($1)', [RUN_LOCK_KEY]).catch(() => {}); }
  } finally { c.release(); }
}
const dropFrom = async (db, label) => {
  const dropped = await boundedTx(db, async (c) => {
    const cur = await listInjections(c, label); const out = [];
    for (const t of cur.triggers) { if (!/^wfc_inject_[0-9a-f]{10}_(revoke|delete)_trg$/.test(t.tgname)) continue; await c.query(`DROP TRIGGER IF EXISTS ${t.tgname} ON ${t.tbl}`); out.push(t.tgname); }
    for (const f of cur.functions) { if (!/^wfc_inject_[0-9a-f]{10}_(revoke|delete)_fn$/.test(f)) continue; await c.query(`DROP FUNCTION IF EXISTS public.${f}()`); out.push(f); }
    return out;
  }, { attempts: ATTEMPTS.cleanup });
  const left = await listInjections(db, label);
  if (left.triggers.length || left.functions.length) throw new Error(`injection cleanup incomplete: ${JSON.stringify(left)}`);
  return { dropped, remaining: 0 };
};

/** Drops the injections of ONE exact run. Idempotent, bounded, verifying. `requireRunDead` first proves that run is no longer executing (independent cleanup). */
export async function dropInjections(db, label, { requireRunDead = false } = {}) {
  hexOf(label);   // exact label only: "all" and patterns are refused here
  return requireRunDead ? whileRunDead(db, () => dropFrom(db, label)) : dropFrom(db, label);
}

/** Owner-initiated removal of stray injections of unknown runs. Needs the explicit confirmation, refuses while any run is active, and touches only wfc_inject_* objects. */
export async function dropStrays(db, { confirmNoOtherRun } = {}) {
  if (confirmNoOtherRun !== true) throw new Error('dropStrays needs confirmNoOtherRun: true');
  return whileRunDead(db, () => dropFrom(db, 'all'));
}

// CLI: node scripts/failure-injection.mjs list [label|all] | drop <exact label> | drop-strays --confirm-no-other-run   (DATABASE_URL from the environment; never printed)
if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, arg = ''] = process.argv.slice(2);
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  try {
    if (cmd === 'list') console.log(JSON.stringify(await listInjections(db, arg || 'all')));
    else if (cmd === 'drop') console.log(JSON.stringify(await dropInjections(db, arg, { requireRunDead: true })));
    else if (cmd === 'drop-strays') console.log(JSON.stringify(await dropStrays(db, { confirmNoOtherRun: arg === '--confirm-no-other-run' })));
    else { console.error('usage: failure-injection.mjs list [label|all] | drop <exact synthetic label> | drop-strays --confirm-no-other-run'); process.exitCode = 2; }
  } catch (e) { console.error('failure injection tool:', e.message); process.exitCode = 1; } finally { await db.end(); }
}
