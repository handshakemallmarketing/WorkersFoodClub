/**
 * WFC-CONS-006 E2 (#223) crosswalk APPLIER. Runs a plan issued by lib/survey-crosswalk.js through the existing canonical
 * adapter (lib/prospect-identity-db.js, migration 043) and through nothing else: no new table, no new SQL function,
 * no second identity store. It talks to PostgreSQL only through the transaction executor the caller supplies, whose `sql`
 * argument is the same tagged-template query function the E1 adapter takes.
 *
 * CALLER TRUST: this module is a library, not an import path, and nothing in the repository wires it to a route, job, script
 * or workflow. It refuses a plan the planner did not issue for a batch labelled synthetic, but that label is the caller's
 * assertion: it does not prove the rows are synthetic, and the transaction executor can be built on any pool, so nothing here
 * stops a caller from pointing it at real rows or a real database. Containment is that it is unwired and unrequired by
 * anything at runtime (tests/node/survey-crosswalk-boundary.test.mjs); any real-data use needs separate owner authorization,
 * review and evidence. It reads no D1, calls no network and takes no environment input.
 *
 * History is append-only. Each response is applied in ONE transaction that first takes the per-prospect lock the E1 functions
 * use, so the history check and the writes cannot interleave with another export. The caller supplies the transaction executor
 * (see pgTransaction); without one the applier refuses. Before a response is written, the stored consent history must be an
 * exact prefix of the planned history; a changed or reordered source row quarantines that response and writes no consent for it. A suppression
 * is applied regardless, because it only restricts.
 */
import { createHash } from 'node:crypto';
import { isIssuedPlan, expectedConsentEvent } from './survey-crosswalk.js';
import { ensureProspect, recordConsent, withdraw, suppress } from './prospect-identity-db.js';

const SYSTEM = 'survey_d1';

/**
 * A transaction executor for a node-postgres Pool: runs fn(sql) on ONE connection between BEGIN and COMMIT, where sql is the
 * same tagged-template shape the adapter takes. Any executor with this contract works; the applier needs one so that the
 * per-prospect lock, the history check and the writes are one unit.
 */
export const pgTransaction = (pool) => async (fn) => {
  const client = await pool.connect();
  const tx = async (strings, ...values) => (await client.query(strings.reduce((a, s, i) => a + '$' + i + s), values)).rows;
  try { await client.query('BEGIN'); const out = await fn(tx); await client.query('COMMIT'); return out; }
  catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
  finally { client.release(); }
};
const prospectIdOf = (ref) => 'prospect:' + createHash('sha256').update(`${SYSTEM}|${ref}`, 'utf8').digest('hex');

/** Planned consent history per purpose, in order, for one response. */
function plannedByPurpose(ops) {
  const out = new Map();
  for (const op of ops) {
    if (op.type !== 'CONSENT' && op.type !== 'WITHDRAW') continue;
    (out.get(op.purpose) ?? out.set(op.purpose, []).get(op.purpose)).push(expectedConsentEvent(op));
  }
  return out;
}

const same = (stored, want) => stored.idempotency_key === want.key && stored.granted === want.granted && stored.wording_version === want.wordingVersion &&
  stored.wording_text === want.wordingText && stored.source === want.source && JSON.stringify([...stored.channels].sort()) === JSON.stringify(want.channels);

/** null when the stored history is an exact prefix of the plan, else the reason it is not. */
async function divergence(sql, prospectId, planned) {
  const stored = await sql`SELECT purpose, granted, wording_version, wording_text, channels, source, idempotency_key
                             FROM acq_consent_event WHERE prospect_id = ${prospectId} ORDER BY purpose, sequence`;
  const byPurpose = new Map();
  for (const e of stored) (byPurpose.get(e.purpose) ?? byPurpose.set(e.purpose, []).get(e.purpose)).push(e);
  for (const [purpose, rows] of byPurpose) {
    const want = planned.get(purpose) ?? [];
    if (rows.length > want.length) return { reason: 'CANONICAL_HISTORY_DIVERGED', byPurpose };
    for (let i = 0; i < rows.length; i += 1) {
      if (same(rows[i], want[i])) continue;
      return { reason: rows[i].idempotency_key === want[i].key ? 'SOURCE_ROW_CHANGED' : 'CANONICAL_HISTORY_DIVERGED', byPurpose };
    }
  }
  return { reason: null, byPurpose };
}

/**
 * When the stored history cannot be reconciled with the export, the stored rows stay exactly as they are. The one thing that
 * still goes through is the source's own last word for a purpose, when that word is restrictive and the stored last word is a
 * grant: the source row is appended as it is (same key, same content), so a stored grant does not stay the latest word after
 * the source has withdrawn it. A source row whose key is already stored with other content cannot be appended; that case stays
 * with review, and survey respondents cannot be verified, so no stored grant becomes contact permission in the meantime.
 */
function restrictiveTail(ops, byPurpose) {
  const lastByPurpose = new Map();
  for (const op of ops) if (op.type === 'CONSENT' || op.type === 'WITHDRAW') lastByPurpose.set(op.purpose, op);
  const storedKeys = new Set([...byPurpose.values()].flat().map((e) => e.idempotency_key));
  const out = [];
  for (const [purpose, op] of lastByPurpose) {
    const stored = byPurpose.get(purpose) ?? [];
    if (!op.restrictive || stored.length === 0 || stored.at(-1).granted !== true) continue;
    if (storedKeys.has(expectedConsentEvent(op).key)) continue;   // keys are per prospect, so check every purpose, not only this one
    out.push(op);
  }
  return out;
}

export async function applySurveyCrosswalk(plan, { transaction } = {}) {
  if (!plan || typeof plan !== 'object' || !isIssuedPlan(plan) || plan.synthetic !== true) throw new Error('IMPORT_NOT_AUTHORIZED: only a plan issued for a synthetic batch can be applied');
  if (typeof transaction !== 'function') throw new Error('TRANSACTION_REQUIRED: validation and writes for one prospect must run in one transaction');
  const actor = `survey-crosswalk:${plan.batchId}`;
  const byRef = new Map();
  for (const op of plan.operations) (byRef.get(op.ref) ?? byRef.set(op.ref, []).get(op.ref)).push(op);

  const responses = {}, quarantine = [...plan.quarantine];
  const held = new Set(plan.quarantine.map((q) => q.ref).filter((r) => r !== null));
  for (const [ref, ops] of byRef) {
    const prospectId = prospectIdOf(ref);
    const outcome = await transaction(async (tx) => {
      await tx`SELECT acq_lock(${prospectId})`;   // same advisory lock the E1 functions take; held to the end of this transaction
      // A response the planner held back keeps its stored history as it is and is not compared. Any other response, even one
      // whose export carries no contact history at all, must show stored history that is a prefix of the planned history.
      const found = held.has(ref) ? { reason: null, byPurpose: new Map() } : await divergence(tx, prospectId, plannedByPurpose(ops));
      const reason = found.reason;
      // Suppression only restricts, so it is applied even when the consent history cannot be; so is the source's restrictive last word.
      const tail = reason ? restrictiveTail(ops, found.byPurpose) : [];
      const todo = reason ? [...ops.filter((op) => op.type === 'ENSURE_PROSPECT' || op.type === 'SUPPRESS'), ...tail] : ops;
      let created = 0, replayed = 0;
      const count = (didCreate) => { if (didCreate) created += 1; else replayed += 1; };
      for (const op of todo) {
        if (op.type === 'ENSURE_PROSPECT') count((await ensureProspect(tx, { system: SYSTEM, ref, actor })).created);
        else if (op.type === 'CONSENT') count((await recordConsent(tx, { prospectId, purpose: op.purpose, granted: op.granted, wordingVersion: op.wordingVersion, wordingText: op.wordingText, channels: op.channels, source: op.source, idempotencyKey: op.key, actor })).created);
        else if (op.type === 'WITHDRAW') count((await withdraw(tx, { prospectId, purpose: op.purpose, idempotencyKey: op.key, actor })).created);
        else if (op.type === 'SUPPRESS') count((await suppress(tx, { prospectId, reason: op.reason, actor })).created);
        else throw new Error('CROSSWALK_OPERATION_UNKNOWN');
      }
      return { reason, created, replayed, restricted: tail.map((op) => op.purpose) };
    });
    if (outcome.reason) quarantine.push({ ref, reason: outcome.reason, consentId: null });
    responses[ref] = outcome.reason
      ? { status: 'QUARANTINED', reason: outcome.reason, prospectId, created: outcome.created, replayed: outcome.replayed, restricted: outcome.restricted }
      : { status: 'APPLIED', reason: null, prospectId, created: outcome.created, replayed: outcome.replayed };
  }
  return Object.freeze({ batchId: plan.batchId, responses, quarantine, skipped: plan.skipped, nextActions: plan.nextActions, notes: plan.notes });
}
