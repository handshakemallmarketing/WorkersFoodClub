/**
 * WFC-CONS-006 E1 persistence adapter for canonical prospect identity and purpose-specific consent (migration 043).
 * Every write is ONE atomic database function call; the database guards the invariants, this module only maps names.
 * Every decision goes through lib/prospect-identity-policy.js on a single consistent snapshot, so the rules have one source.
 * `sql` is a tagged-template query function returning rows (the neon driver, or a test wrapper).
 * Nothing here authenticates a caller. `readerAuthorized` must come from a server-side authorization boundary
 * (for example requireApplicationAuth), never from a request body.
 */
import { prospectSourceKey, classifyGuestVerification, classifyProspectRelationship, classifyPurposePermission } from './prospect-identity-policy.js';

const one = (rows) => rows[0] ?? null;

export async function ensureProspect(sql, { system, ref, actor }) {
  prospectSourceKey(system, ref);   // fail early with PROSPECT_SOURCE_INVALID, before any database call
  const r = one(await sql`SELECT out_prospect_id, out_created FROM acq_ensure_prospect(${system}, ${ref}, ${actor})`);
  return { prospectId: r.out_prospect_id, created: r.out_created };
}

export async function recordVerification(sql, { prospectId, evidenceRef, actor }) {
  const r = one(await sql`SELECT out_verification_id, out_created FROM acq_record_verification(${prospectId}, ${evidenceRef}, ${actor})`);
  return { verificationId: r.out_verification_id, created: r.out_created };
}

export async function recordConsent(sql, { prospectId, purpose, granted, wordingVersion, wordingText, channels, source, idempotencyKey, actor }) {
  const r = one(await sql`SELECT out_event_id, out_sequence, out_created FROM acq_record_consent(${prospectId}, ${purpose}, ${granted}, ${wordingVersion}, ${wordingText}, ${channels}::text[], ${source}, ${idempotencyKey}, ${actor})`);
  return { eventId: r.out_event_id, sequence: Number(r.out_sequence), created: r.out_created };
}

export async function linkProspect(sql, { prospectId, participantId, membershipId, reviewEvidenceId, actor }) {
  const r = one(await sql`SELECT out_link_id, out_created FROM acq_link_prospect(${prospectId}, ${participantId}, ${membershipId}, ${reviewEvidenceId}, ${actor})`);
  return { linkId: r.out_link_id, created: r.out_created };
}

export async function revokeLink(sql, { linkId, reason, actor }) {
  const r = one(await sql`SELECT out_revoked FROM acq_revoke_link(${linkId}, ${reason}, ${actor})`);
  return { revoked: r.out_revoked };
}

export async function suppress(sql, { prospectId, reason, actor }) {
  const r = one(await sql`SELECT out_created FROM acq_suppress(${prospectId}, ${reason}, ${actor})`);
  return { created: r.out_created };
}

/** purpose: 'followup' | 'marketing' | 'all'. 'all' also suppresses contact. Atomic and replay-safe on idempotencyKey. */
export async function withdraw(sql, { prospectId, purpose, idempotencyKey, actor }) {
  const r = one(await sql`SELECT out_created FROM acq_withdraw(${prospectId}, ${purpose}, ${idempotencyKey}, ${actor})`);
  return { created: r.out_created };
}

/** One consistent snapshot, or null when the prospect does not exist. Carries no name, phone or other contact data. */
export async function loadSnapshot(sql, prospectId) {
  const r = one(await sql`SELECT acq_snapshot(${prospectId}) AS snapshot`);
  const s = r?.snapshot ?? null;
  return typeof s === 'string' ? JSON.parse(s) : s;
}

/**
 * Decide, from the stored evidence and the CURRENT state of the guest source, what this prospect may be used for.
 * Re-verifies the guest contact at read time: if the source challenge was revoked, or the lead was purged, the answer is
 * fail-closed while the consent history stays on record. Results are classification only: never membership, demand,
 * a commitment or authority to send anything.
 */
export async function evaluateProspect(sql, { prospectId, purpose, channel, readerAuthorized }) {
  const snap = await loadSnapshot(sql, prospectId);
  if (!snap) return null;
  const sourceKey = prospectSourceKey(snap.sourceSystem, snap.sourceRef);
  let verification = { status: 'UNVERIFIED', evidenceId: null };
  if (snap.verification && snap.sourceSystem === 'guest_intent' && snap.lead) {
    const fresh = classifyGuestVerification(snap.lead, snap.challenges);
    if (fresh.status === 'CONTACT_VERIFIED' && fresh.evidenceId === snap.verification.evidenceRef) verification = fresh;
  }
  const confirmedLinks = snap.links.map((l) => ({
    sourceKey, linkId: l.linkId, status: 'CONFIRMED', participantId: l.participantId, primaryMembershipId: l.membershipId,
    reviewEvidenceId: l.reviewEvidenceId, verificationEvidenceId: verification.evidenceId,
  }));
  const relationship = classifyProspectRelationship({ sourceKey, verification, confirmedLinks, readerAuthorized });
  const events = snap.events.map((e) => ({ sourceKey, eventId: e.eventId, purpose: e.purpose, sequence: Number(e.sequence), granted: e.granted,
    wordingVersion: e.wordingVersion, wordingText: e.wordingText, channels: e.channels, source: e.source }));
  const permission = classifyPurposePermission({ sourceKey, purpose, channel, events, suppressed: snap.suppressed, verification, readerAuthorized });
  return Object.freeze({ prospectId: snap.prospectId, state: snap.state, relationship, permission });
}
