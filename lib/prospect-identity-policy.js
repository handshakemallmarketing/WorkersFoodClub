/**
 * WFC-CONS-006 E1 pure policy foundation. This module never authenticates,
 * stores, merges or delivers anything. Inputs MUST come from a future
 * authorized canonical PostgreSQL reader, not from an HTTP request.
 * Its results are classification only; never membership, demand or send authority.
 */
const CONTACT_PURPOSES = new Set(['followup', 'marketing']);
const CHANNELS = new Set(['whatsapp', 'sms', 'call']);
// Exact existing c3 purpose wording; a version/text change requires review.
const C3_CONTACT_WORDING = Object.freeze({
  followup: 'Contact me about the groceries and household items and quantities I said I need, and about specific offers that match them.',
  marketing: 'Send me ongoing offers and news from WorkersFoodClub.',
});
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,160}$/.test(value);
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
const deny = status => Object.freeze({ status, householdMembershipId: null, participantId: null, economicClassification: 'NON_COMMITMENT' });

/** Existing lead_id/response ID, never a name, phone hash, or newly issued member number. */
export function prospectSourceKey(system, ref) {
  if (!['guest_intent', 'survey_d1'].includes(system) || !identifier(ref)) throw new Error('PROSPECT_SOURCE_INVALID');
  return JSON.stringify([system, ref]);
}

/**
 * A lead's timestamp alone is not a proof of a household link.
 * Match a unique USED challenge at the source's verified time. Source 040
 * has no used_at; inconsistent/ambiguous legacy records require review.
 */
export function classifyGuestVerification(lead, challenges) {
  if (!identifier(lead?.lead_id) || !Array.isArray(challenges)) return Object.freeze({status:'UNVERIFIED', evidenceId:null});
  const verified = date(lead.verified_at);
  if (verified === null) return Object.freeze({status:'UNVERIFIED', evidenceId:null});
  const byId = new Map();
  for (const c of challenges) {
    if (c?.lead_id !== lead.lead_id || !identifier(c.challenge_id)) continue;
    const key = JSON.stringify([c.state, c.created_at, c.expires_at]);
    if (byId.has(c.challenge_id) && byId.get(c.challenge_id).key !== key) {
      return Object.freeze({status:'REVIEW_REQUIRED', evidenceId:null});
    }
    byId.set(c.challenge_id,{key,c});
  }
  const valid = [...byId.values()].map(x=>x.c).filter(c => {
    const from = date(c.created_at), until = date(c.expires_at);
    return c.state === 'USED' && from !== null && until !== null && from <= verified && verified < until;
  });
  return valid.length === 1
    ? Object.freeze({status:'CONTACT_VERIFIED', sourceKey:prospectSourceKey('guest_intent',lead.lead_id), evidenceId:valid[0].challenge_id})
    : Object.freeze({status:'REVIEW_REQUIRED', evidenceId:null});
}

/**
 * Evaluate only source-backed confirmed relationships. The future adapter
 * must independently authenticate the reader and resolve the existing
 * participant and primary membership, including history and conflict checks.
 * This module cannot create/confirm a link or establish membership.
 */
export function classifyProspectRelationship({sourceKey, verification, confirmedLinks, readerAuthorized} = {}) {
  if (readerAuthorized !== true) return deny('ACCESS_DENIED');
  if (typeof sourceKey !== 'string' || !Array.isArray(confirmedLinks)) return deny('REVIEW_REQUIRED');
  if (verification?.status !== 'CONTACT_VERIFIED' || verification.sourceKey !== sourceKey || !identifier(verification.evidenceId)) return deny('UNVERIFIED');
  const matches = new Map();
  for (const link of confirmedLinks) {
    if (link?.sourceKey !== sourceKey || link.status !== 'CONFIRMED') continue;
    if (!identifier(link.linkId) || !identifier(link.participantId) || !identifier(link.primaryMembershipId) ||
        !identifier(link.reviewEvidenceId) || link.verificationEvidenceId !== verification.evidenceId) return deny('REVIEW_REQUIRED');
    const signature = JSON.stringify([link.participantId,link.primaryMembershipId,link.reviewEvidenceId,link.verificationEvidenceId]);
    if (matches.has(link.linkId) && matches.get(link.linkId).signature !== signature) return deny('REVIEW_REQUIRED');
    matches.set(link.linkId, {signature,link});
  }
  if (matches.size === 0) return deny('VERIFIED_CONTACT_UNLINKED');
  if (matches.size !== 1) return deny('REVIEW_REQUIRED');
  const {link} = [...matches.values()][0];
  return Object.freeze({status:'CONFIRMED_RELATIONSHIP', participantId:link.participantId, householdMembershipId:link.primaryMembershipId, economicClassification:'NON_COMMITMENT'});
}

/**
 * Latest source consent per purpose, provided only by a reviewed canonical
 * reader with monotonic event sequence (not an untrusted client timestamp).
 * Historical c2 grants are not silently broadened to c3. A suppression or
 * withdrawal always blocks contact. A true result is purpose/channel evidence
 * only; no authorization to send, activate or disclose contact information.
 */
export function classifyPurposePermission({sourceKey, purpose, channel, events, suppressed, verification, readerAuthorized} = {}) {
  if (readerAuthorized !== true || suppressed !== false || verification?.status !== 'CONTACT_VERIFIED' ||
      !identifier(verification.evidenceId) || verification.sourceKey !== sourceKey || typeof sourceKey !== 'string' ||
      !CONTACT_PURPOSES.has(purpose) || !CHANNELS.has(channel) || !Array.isArray(events)) return false;
  const matching = new Map(), sequences = new Map();
  for (const e of events) {
    if (e?.sourceKey !== sourceKey || e.purpose !== purpose) continue;
    if (!identifier(e.eventId) || !Number.isSafeInteger(e.sequence) || e.sequence <= 0 ||
        typeof e.granted !== 'boolean' || !['c2','c3'].includes(e.wordingVersion) ||
        typeof e.wordingText !== 'string' || !e.wordingText.trim() ||
        !Array.isArray(e.channels) || e.channels.some(c=>!CHANNELS.has(c)) ||
        !['survey','optout_page','backoffice_withdrawal'].includes(e.source) || (e.source !== 'survey' && e.granted)) return false;
    const signature = JSON.stringify([e.sequence,e.granted,e.wordingVersion,e.wordingText,[...new Set(e.channels)].sort(),e.source]);
    if (matching.has(e.eventId) && matching.get(e.eventId).signature !== signature) return false;
    if (sequences.has(e.sequence) && sequences.get(e.sequence) !== e.eventId) return false;
    sequences.set(e.sequence,e.eventId);
    matching.set(e.eventId,{signature,e});
  }
  const ordered = [...matching.values()].map(x=>x.e).sort((a,b)=>b.sequence-a.sequence);
  const latest = ordered[0];
  return Boolean(latest?.granted === true && latest.wordingVersion === 'c3' &&
    latest.source === 'survey' && latest.wordingText === C3_CONTACT_WORDING[purpose] && latest.channels.includes(channel));
}
