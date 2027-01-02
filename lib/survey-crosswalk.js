/**
 * WFC-CONS-006 E2 (#223) survey-to-canonical crosswalk PLANNER. Pure: no database, no network, no clock.
 *
 * Input is an export shaped like the survey D1 tables (responses, consents, suppression). Output is a deterministic
 * list of operations for the existing canonical prospect/consent adapter (lib/prospect-identity-db.js, migration 043),
 * plus what was held back and why. Decisions about permission stay in lib/prospect-identity-policy.js; nothing here
 * grants, verifies, links or sends anything.
 *
 * CALLER TRUST: `synthetic: true` with a batch id that starts with `synthetic-` is an assertion by the caller, not something this
 * module can check. It labels a plan; it does not prove the rows are synthetic, and nothing here stops a caller from passing
 * real rows under that label. What the repository does instead is keep the modules unwired: no route, registry entry, job,
 * script or import outside their tests (tests/node/survey-crosswalk-boundary.test.mjs), and no environment, network or file
 * access inside them. Any future real-data path needs its own owner authorization, review and evidence.
 *
 * Untrusted source text: wording text is copied into a plan only when it carries no contact data (no digit run that looks like
 * a phone number, no email, none of the names or phones in the export) and is not oversized; otherwise the response is
 * quarantined without copying the text. Suppression sources are reported by count, never by value. Wording that is
 * legitimate but is refused by these guards fails closed and needs review; it is not rewritten.
 *
 * Rules, all fail-closed:
 *  - one prospect per response, keyed by the source tuple (survey_d1, response-<id>); never by phone or name;
 *  - only the followup and marketing purposes cross over; survey_admin and airtime are skipped, never mapped;
 *  - wording version and text are carried exactly; c2 is never relabelled c3;
 *  - a response the canonical rules cannot represent exactly is quarantined whole: nothing is planned for it;
 *  - suppression and withdrawal only restrict, and reach every response that shares the suppressed phone;
 *  - phone numbers and names are read only to group responses in memory and never appear in the plan.
 */
const CONTACT_PURPOSES = new Set(['followup', 'marketing']);
const NON_CONTACT_PURPOSES = new Set(['survey_admin', 'airtime']);
const CHANNELS = new Set(['whatsapp', 'sms', 'call']);
const STAFF_WITHDRAWAL_TEXT = 'Withdrawal recorded by staff';   // must equal what acq_withdraw writes
const WORDING_MAX = 2000;
const DIGIT_RUN = /(?:\+?\d[\s().-]?){7,}/;
const EMAIL = /\S@\S/;
const ISSUED = new WeakSet();

export const isIssuedPlan = (plan) => ISSUED.has(plan);

/** Freezes a value and everything reachable from it, so an issued plan cannot be changed at any depth. */
function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const v of Object.values(value)) deepFreeze(v);
  return value;
}

const refOf = (id) => `response-${id}`;
const validId = (id) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
const blank = (v) => typeof v !== 'string' || v.trim() === '';
const phoneOf = (v) => (blank(v) ? null : v.trim());
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const digitsOf = (v) => String(v ?? '').replace(/\D/g, '');

/** Names and phones found anywhere in the export, held in memory only, to recognise them inside free text. */
function contactTerms(bundle) {
  const names = new Set(), phones = new Set();
  const take = (row) => {
    if (!row || typeof row !== 'object') return;
    if (typeof row.name === 'string' && row.name.trim().length >= 3) names.add(row.name.trim().toLowerCase());
    const d = digitsOf(row.phone);
    if (d.length >= 5) phones.add(d);
  };
  for (const list of [bundle.responses, bundle.suppressions, bundle.previousResponses]) if (Array.isArray(list)) list.forEach(take);
  return { names: [...names], phones: [...phones] };
}

/** True when free text looks like or contains contact data. Fails closed: a false positive is quarantined for review. */
function carriesContactData(text, terms) {
  if (DIGIT_RUN.test(text) || EMAIL.test(text)) return true;
  const lower = text.toLowerCase(), digits = digitsOf(text);
  return terms.names.some((n) => lower.includes(n)) || terms.phones.some((p) => digits.includes(p));
}

/** Canonical consent event a planned operation must produce. The applier compares this with what is already stored. */
export function expectedConsentEvent(op) {
  if (op.type === 'WITHDRAW') {
    return { purpose: op.purpose, granted: false, wordingVersion: 'c3', wordingText: STAFF_WITHDRAWAL_TEXT, channels: [], source: 'backoffice_withdrawal', key: `${op.key}:${op.purpose}` };
  }
  return { purpose: op.purpose, granted: op.granted, wordingVersion: op.wordingVersion, wordingText: op.wordingText, channels: [...new Set(op.channels)].sort(), source: op.source, key: op.key };
}

function channelsOf(raw) {
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return { reason: 'CHANNELS_INVALID' }; }
  if (!Array.isArray(parsed) || parsed.some((c) => typeof c !== 'string')) return { reason: 'CHANNELS_INVALID' };
  if (parsed.some((c) => !CHANNELS.has(c))) return { reason: 'CHANNEL_UNKNOWN' };
  return { channels: [...new Set(parsed)].sort() };
}

/** One consent row -> an operation, a skip, or a reason it cannot be represented exactly. */
function planRow(ref, row, terms) {
  if (NON_CONTACT_PURPOSES.has(row.purpose)) return { skip: { ref, consentId: row.id, purpose: row.purpose, reason: 'NON_CONTACT_PURPOSE' } };
  if (!CONTACT_PURPOSES.has(row.purpose)) return { reason: 'UNKNOWN_PURPOSE' };
  if (row.granted !== 0 && row.granted !== 1) return { reason: 'GRANTED_FLAG_INVALID' };
  const granted = row.granted === 1, key = `sv:consent-${row.id}`;
  if (!['survey', 'optout_page', 'admin'].includes(row.source)) return { reason: 'SOURCE_UNSUPPORTED' };
  if (row.source !== 'survey' && granted) return { reason: 'WITHDRAWAL_SOURCE_CANNOT_GRANT' };
  if (row.source === 'admin') return { op: { type: 'WITHDRAW', ref, purpose: row.purpose, restrictive: true, key, consentId: row.id } };
  if (!['c2', 'c3'].includes(row.wording_version)) return { reason: 'WORDING_VERSION_UNSUPPORTED' };
  if (blank(row.wording_text)) return { reason: 'WORDING_TEXT_MISSING' };
  if (typeof row.wording_text !== 'string' || row.wording_text.length > WORDING_MAX) return { reason: 'WORDING_TEXT_TOO_LONG' };
  if (carriesContactData(row.wording_text, terms)) return { reason: 'WORDING_TEXT_CONTAINS_CONTACT_DATA' };
  const ch = channelsOf(row.channels);
  if (ch.reason) return { reason: ch.reason };
  if (granted && ch.channels.length === 0) return { reason: 'GRANT_WITHOUT_CHANNEL' };
  return { op: { type: 'CONSENT', ref, purpose: row.purpose, granted, restrictive: !granted, wordingVersion: row.wording_version, wordingText: row.wording_text, channels: ch.channels, source: row.source, key, consentId: row.id } };
}

export function planSurveyCrosswalk(bundle) {
  if (!bundle || typeof bundle !== 'object' || typeof bundle.batchId !== 'string' || !bundle.batchId || !Array.isArray(bundle.responses) || !Array.isArray(bundle.consents)) {
    throw new Error('BATCH_INVALID');
  }
  const suppressions = Array.isArray(bundle.suppressions) ? bundle.suppressions : [];
  const previous = new Map((Array.isArray(bundle.previousResponses) ? bundle.previousResponses : []).filter((r) => validId(r?.id)).map((r) => [r.id, phoneOf(r.phone)]));
  const synthetic = bundle.synthetic === true && /^synthetic[-:][A-Za-z0-9:_-]{0,140}$/.test(bundle.batchId);

  const terms = contactTerms(bundle);
  const squash = (v) => String(v).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (DIGIT_RUN.test(bundle.batchId) || carriesContactData(bundle.batchId, terms) || terms.names.some((n) => squash(n).length >= 3 && squash(bundle.batchId).includes(squash(n)))) throw new Error('BATCH_INVALID');

  const quarantine = [], skipped = [], notes = [], operations = [], nextActions = {};
  const hold = (ref, reason, consentId = null) => quarantine.push({ ref, reason, consentId });

  // responses grouped by id: an id that appears twice cannot be trusted
  const byId = new Map();
  for (const r of bundle.responses) {
    if (!validId(r?.id)) { hold(null, 'INVALID_RESPONSE_ID'); continue; }
    (byId.get(r.id) ?? byId.set(r.id, []).get(r.id)).push(r);
  }
  const ids = [...byId.keys()].sort((a, b) => a - b);

  // phone groups (memory only) for ambiguity and suppression
  const groups = new Map();
  for (const id of ids) for (const r of byId.get(id)) {
    const p = phoneOf(r.phone);
    if (p) (groups.get(p) ?? groups.set(p, new Set()).get(p)).add(id);
  }
  const suppressionByPhone = new Map();
  let unknownSources = 0;
  for (const s of suppressions) {
    const p = phoneOf(s?.phone);
    if (!p) continue;
    const reason = s.source === 'optout_page' ? 'OPT_OUT' : 'STAFF';
    if (s.source !== 'optout_page' && s.source !== 'admin') unknownSources += 1;
    if (!suppressionByPhone.has(p) || reason === 'OPT_OUT') suppressionByPhone.set(p, reason);
  }
  if (unknownSources > 0) notes.push({ code: 'SUPPRESSION_SOURCE_UNRECOGNISED', detail: `${unknownSources} suppression row(s) with an unrecognised source suppress as STAFF; the source text is not copied and its meaning is not assumed to be narrower` });

  // a consent id is a table-wide key in the source: the same id under two responses is an inconsistent export
  const idCount = new Map();
  for (const c of bundle.consents) if (validId(c?.id)) idCount.set(c.id, (idCount.get(c.id) ?? 0) + 1);
  const repeatedIds = new Set([...idCount].filter(([, n]) => n > 1).map(([id]) => id));

  // consent rows by response
  const rowsByResponse = new Map();
  for (const c of bundle.consents) {
    const rid = c?.response_id;
    if (!validId(rid) || !byId.has(rid)) { hold(validId(rid) ? refOf(rid) : null, 'ORPHAN_CONSENT', validId(c?.id) ? c.id : null); continue; }
    (rowsByResponse.get(rid) ?? rowsByResponse.set(rid, []).get(rid)).push(c);
  }
  // an ORPHAN row names a response that is not in the export: there is nothing to attach it to
  for (const q of quarantine) if (q.reason === 'ORPHAN_CONSENT') q.ref = null;

  for (const id of ids) {
    const ref = refOf(id), rows = byId.get(id);
    const reasons = new Set();
    const phones = rows.map((r) => phoneOf(r.phone));
    if (rows.length > 1) reasons.add('DUPLICATE_RESPONSE_ID');
    else {
      if (phones[0] && groups.get(phones[0]).size > 1) reasons.add('AMBIGUOUS_IDENTITY');
      if (previous.has(id) && previous.get(id) !== phones[0]) reasons.add('CONTACT_CHANGED');
    }
    const planned = [], localSkips = [];
    if (reasons.size === 0) {
      const mine = (rowsByResponse.get(id) ?? []).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const seenIds = new Set(), lastTs = new Map();
      for (const row of mine) {
        if (!validId(row.id) || seenIds.has(row.id) || repeatedIds.has(row.id)) { reasons.add('DUPLICATE_CONSENT_ID'); hold(ref, 'DUPLICATE_CONSENT_ID', validId(row.id) ? row.id : null); continue; }
        seenIds.add(row.id);
        const r = planRow(ref, row, terms);
        if (r.skip) { localSkips.push(r.skip); continue; }
        if (r.reason) { reasons.add(r.reason); hold(ref, r.reason, row.id); continue; }
        const prior = lastTs.get(row.purpose);
        if (!Number.isFinite(row.ts) || (prior !== undefined && row.ts < prior)) { reasons.add('TIMESTAMP_ORDER_CONFLICT'); hold(ref, 'TIMESTAMP_ORDER_CONFLICT', row.id); continue; }
        lastTs.set(row.purpose, row.ts);
        planned.push(r.op);
      }
    }
    for (const r of reasons) if (!quarantine.some((q) => q.ref === ref && q.reason === r)) hold(ref, r);

    const suppressReason = phones.map((p) => (p ? suppressionByPhone.get(p) : undefined)).find((x) => x) ?? null;
    const held = reasons.size > 0;
    if (!held || suppressReason) operations.push({ type: 'ENSURE_PROSPECT', ref });
    if (!held) { operations.push(...planned); skipped.push(...localSkips); }
    if (suppressReason) operations.push({ type: 'SUPPRESS', ref, reason: suppressReason, key: `sv:suppression-${ref}` });

    nextActions[ref] = suppressReason ? 'NONE_SUPPRESSED'
      : reasons.has('AMBIGUOUS_IDENTITY') ? 'REVIEW_AMBIGUOUS_IDENTITY'
      : reasons.has('CONTACT_CHANGED') ? 'REVERIFY_CHANGED_CONTACT'
      : held ? 'REVIEW_QUARANTINE' : 'AWAIT_CONTACT_VERIFICATION';
  }

  quarantine.sort((a, b) => cmp(String(a.ref), String(b.ref)) || cmp(a.reason, b.reason) || cmp(a.consentId ?? 0, b.consentId ?? 0));
  skipped.sort((a, b) => a.consentId - b.consentId);
  const plan = deepFreeze({
    batchId: bundle.batchId, synthetic, operations, quarantine, skipped, notes, nextActions,
    summary: { responses: ids.length, operations: operations.length, quarantined: new Set(quarantine.map((q) => q.ref)).size, skipped: skipped.length },
  });
  ISSUED.add(plan);
  return plan;
}
