/**
 * WFC-CONS-006 E2 (#223) crosswalk APPLIER. Runs a plan issued by lib/survey-crosswalk.js through the existing canonical
 * adapter (lib/prospect-identity-db.js, migration 043) and through nothing else: no new table, no new SQL function,
 * no second identity store. `sql` is the same tagged-template query function the E1 adapter takes.
 *
 * Authority: this module is a library, not an import path. It refuses anything that is not a plan the planner issued for a
 * synthetic batch, so it cannot be pointed at real survey data until the owner authorizes that separately and this gate is
 * changed in review. Nothing here reads D1, calls a network, or accepts contact data.
 *
 * History is append-only. Before a response is written, the stored consent history must be an exact prefix of the
 * planned history; a changed or reordered source row quarantines that response and writes no consent for it. A suppression
 * is applied regardless, because it only restricts.
 */
import { createHash } from 'node:crypto';
import { isIssuedPlan, expectedConsentEvent } from './survey-crosswalk.js';
import { ensureProspect, recordConsent, withdraw, suppress } from './prospect-identity-db.js';

const SYSTEM = 'survey_d1';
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
    if (rows.length > want.length) return 'CANONICAL_HISTORY_DIVERGED';
    for (let i = 0; i < rows.length; i += 1) {
      if (same(rows[i], want[i])) continue;
      return rows[i].idempotency_key === want[i].key ? 'SOURCE_ROW_CHANGED' : 'CANONICAL_HISTORY_DIVERGED';
    }
  }
  return null;
}

export async function applySurveyCrosswalk(sql, plan) {
  if (!plan || typeof plan !== 'object' || !isIssuedPlan(plan) || plan.synthetic !== true) throw new Error('IMPORT_NOT_AUTHORIZED: only a plan issued for a synthetic batch can be applied');
  const actor = `survey-crosswalk:${plan.batchId}`;
  const byRef = new Map();
  for (const op of plan.operations) (byRef.get(op.ref) ?? byRef.set(op.ref, []).get(op.ref)).push(op);

  const responses = {}, quarantine = [...plan.quarantine];
  for (const [ref, ops] of byRef) {
    const prospectId = prospectIdOf(ref);
    // A plan with no consent operation is a held-back response: its stored history stays as it is and is not compared.
    const planned = plannedByPurpose(ops);
    const reason = planned.size > 0 ? await divergence(sql, prospectId, planned) : null;
    // Suppression only restricts, so it is applied even when the consent history cannot be.
    const todo = reason ? ops.filter((op) => op.type === 'ENSURE_PROSPECT' || op.type === 'SUPPRESS') : ops;
    if (reason) quarantine.push({ ref, reason, consentId: null });
    let created = 0, replayed = 0;
    const count = (didCreate) => { if (didCreate) created += 1; else replayed += 1; };
    for (const op of todo) {
      if (op.type === 'ENSURE_PROSPECT') count((await ensureProspect(sql, { system: SYSTEM, ref, actor })).created);
      else if (op.type === 'CONSENT') count((await recordConsent(sql, { prospectId, purpose: op.purpose, granted: op.granted, wordingVersion: op.wordingVersion, wordingText: op.wordingText, channels: op.channels, source: op.source, idempotencyKey: op.key, actor })).created);
      else if (op.type === 'WITHDRAW') count((await withdraw(sql, { prospectId, purpose: op.purpose, idempotencyKey: op.key, actor })).created);
      else if (op.type === 'SUPPRESS') count((await suppress(sql, { prospectId, reason: op.reason, actor })).created);
      else throw new Error('CROSSWALK_OPERATION_UNKNOWN');
    }
    responses[ref] = reason ? { status: 'QUARANTINED', reason, prospectId, created, replayed } : { status: 'APPLIED', reason: null, prospectId, created, replayed };
  }
  return Object.freeze({ batchId: plan.batchId, responses, quarantine, skipped: plan.skipped, nextActions: plan.nextActions, notes: plan.notes });
}
