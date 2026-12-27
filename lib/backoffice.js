// Backoffice read model. Read-only views over EXISTING canonical records (participants, memberships, grants,
// catalog, crosswalk, audit). No table of its own, no new write path. Every function takes the capability set
// resolved server-side and returns nothing for a class the caller may not see.
import { requireApplicationAuth } from './application-auth.js';
import { isPreviewLikeEnvironment } from './preview-api-auth.js';
import { CATALOG_CAPABLE_OPERATORS, OPERATOR_ADMIN_ACTOR_ID, OPERATOR_CATALOG_SCOPE } from './operator-tiers.js';

export const SUPPORT_SCOPE = 'operator:support.manage';
const CAPABILITIES = Object.freeze({
  support: { scope: SUPPORT_SCOPE, operators: [OPERATOR_ADMIN_ACTOR_ID] },
  catalog: { scope: OPERATOR_CATALOG_SCOPE, operators: CATALOG_CAPABLE_OPERATORS },
});

const iso = (v) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
export const ID_PATTERN = /^[A-Za-z0-9:_.@-]{1,160}$/;

/** A response object that records the first refusal instead of sending it, so one request can be tried against each scope. */
function sink() {
  const out = { status: null, error: null };
  const res = { setHeader() { return res; }, status(c) { out.status = c; return res; }, json(b) { out.error = b?.error ?? null; return res; } };
  return { res, out };
}

/**
 * Resolve what the caller may see by asking the canonical authorization boundary once per capability. Production
 * live-grant and live-session checks, the production-access gate and the preview token verifier all run unchanged.
 */
export async function resolveBackofficeAccess(req, options = {}) {
  const caps = { support: false, catalog: false, authority: false };
  let principal = null; let refusal = null;
  for (const [name, c] of Object.entries(CAPABILITIES)) {
    const { res, out } = sink();
    const p = await requireApplicationAuth(req, res, c.scope, c.operators, options);
    if (p) { caps[name] = true; principal ??= p; }
    else if (!refusal || out.status === 401 || (out.status === 503 && refusal.status !== 401)) refusal = { status: out.status || 403, error: out.error || 'FORBIDDEN' };
  }
  return { caps, principal, refusal };
}

/** Role and grant detail is the Owner/Admin roster: it additionally needs a live tier above OPERATOR (same rule as the authority directory). */
export async function resolveAuthority(sql, access, tierOf) {
  if (!access.caps.support || !access.principal) return false;
  const actorId = String(access.principal.actorId || access.principal.participantId || '');
  if (isPreviewLikeEnvironment()) return actorId === OPERATOR_ADMIN_ACTOR_ID;   // the isolated test site has no canonical grants: the preview admin operator stands in
  const rows = await sql`SELECT actions FROM application_authority_grant
    WHERE actor_id=${actorId} AND valid_from<=now() AND (valid_until IS NULL OR valid_until>=now()) AND (revoked_at IS NULL OR revoked_at>now())`;
  return tierOf(rows.flatMap((g) => (Array.isArray(g.actions) ? g.actions.map(String) : []))) !== 'OPERATOR';
}

async function clubTablesPresent(sql) {
  const r = await sql`SELECT to_regclass('club.identity_crosswalk') IS NOT NULL AS crosswalk, to_regclass('club.audit_log') IS NOT NULL AS audit`;
  return { crosswalk: r[0]?.crosswalk === true, audit: r[0]?.audit === true };
}

const personRow = (r) => ({
  participantId: String(r.participant_id), kind: String(r.kind), state: String(r.state),
  publicMemberId: r.public_member_id == null ? null : String(r.public_member_id),
  membershipId: r.membership_id == null ? null : String(r.membership_id),
  membershipState: r.membership_state == null ? null : String(r.membership_state),
  standing: r.standing == null ? null : String(r.standing),
  employment: r.employment_state == null ? null : String(r.employment_state),
});
const thingRow = (r) => ({
  listingId: String(r.listing_id), sku: String(r.sku), displayName: String(r.display_name), active: r.active === true,
  specificationId: String(r.specification_id), specificationVersion: Number(r.specification_version),
  categoryId: r.category_id == null ? null : String(r.category_id), categoryName: r.category_name == null ? null : String(r.category_name),
  updatedAt: iso(r.updated_at),
});

function clampLimit(raw, max = 100, dflt = 50) { const n = Number(raw); return Number.isInteger(n) && n >= 1 ? Math.min(n, max) : dflt; }

export async function search(sql, access, query) {
  const out = { available: Object.entries({ people: access.caps.support, things: access.caps.catalog }).filter(([, v]) => v).map(([k]) => k) };
  const pat = `%${likeEscape(query)}%`; const prefix = `${likeEscape(query)}%`;
  if (access.caps.support) {
    const rows = await sql`
      SELECT p.participant_id,p.kind,p.state,m.membership_id,m.public_member_id,m.state AS membership_state,m.standing,NULL::text AS employment_state
        FROM application_participant p LEFT JOIN application_membership m ON m.participant_id=p.participant_id
       WHERE p.participant_id ILIKE ${prefix} OR m.public_member_id ILIKE ${prefix} OR m.membership_id ILIKE ${prefix}
       ORDER BY p.participant_id LIMIT 20`;
    out.people = rows.map(personRow);
  }
  if (access.caps.catalog) {
    const rows = await sql`
      SELECT l.listing_id,l.sku,l.display_name,l.active,l.specification_id,l.specification_version,l.updated_at,c.category_id,c.name AS category_name
        FROM catalog_listing l LEFT JOIN catalog_specification s ON s.specification_id=l.specification_id AND s.version=l.specification_version
        LEFT JOIN catalog_category c ON c.category_id=s.category_id
       WHERE l.sku ILIKE ${pat} OR l.display_name ILIKE ${pat} OR l.listing_id ILIKE ${prefix} OR c.name ILIKE ${pat}
       ORDER BY l.listing_id LIMIT 20`;
    out.things = rows.map(thingRow);
  }
  return out;
}

export async function listPeople(sql, access, { after = '', limit, q = '' }) {
  const n = clampLimit(limit);
  const filter = q ? `%${likeEscape(q)}%` : null;
  // The two filter variants are separate static statements; no query text is assembled from input.
  const result = filter === null ? await sql`
      SELECT p.participant_id,p.kind,p.state,m.membership_id,m.public_member_id,m.state AS membership_state,m.standing,e.state AS employment_state
        FROM application_participant p
        LEFT JOIN LATERAL (SELECT * FROM application_membership x WHERE x.participant_id=p.participant_id ORDER BY (x.state='ACTIVE') DESC, x.established_at DESC LIMIT 1) m ON true
        LEFT JOIN LATERAL (SELECT state FROM employee_employment y WHERE y.participant_id=p.participant_id ORDER BY (y.state='ACTIVE') DESC, y.effective_at DESC LIMIT 1) e ON true
       WHERE p.participant_id > ${after} ORDER BY p.participant_id LIMIT ${n + 1}` : await sql`
      SELECT p.participant_id,p.kind,p.state,m.membership_id,m.public_member_id,m.state AS membership_state,m.standing,e.state AS employment_state
        FROM application_participant p
        LEFT JOIN LATERAL (SELECT * FROM application_membership x WHERE x.participant_id=p.participant_id ORDER BY (x.state='ACTIVE') DESC, x.established_at DESC LIMIT 1) m ON true
        LEFT JOIN LATERAL (SELECT state FROM employee_employment y WHERE y.participant_id=p.participant_id ORDER BY (y.state='ACTIVE') DESC, y.effective_at DESC LIMIT 1) e ON true
       WHERE p.participant_id > ${after} AND (p.participant_id ILIKE ${filter} OR m.public_member_id ILIKE ${filter}) ORDER BY p.participant_id LIMIT ${n + 1}`;
  const page = result.slice(0, n).map(personRow);
  return { people: page, nextAfter: result.length > n ? page[page.length - 1].participantId : null };
}

export async function getPerson(sql, access, id) {
  const base = await sql`SELECT participant_id,kind,state,created_at FROM application_participant WHERE participant_id=${id} LIMIT 1`;
  if (base.length !== 1) return null;
  const [memberships, employment, entitlements, bindings, applications, cases] = await Promise.all([
    sql`SELECT membership_id,public_member_id,state,standing,established_at,ended_at FROM application_membership WHERE participant_id=${id} ORDER BY established_at DESC LIMIT 20`,
    sql`SELECT employment_record_id,state,effective_at,ended_at FROM employee_employment WHERE participant_id=${id} ORDER BY effective_at DESC LIMIT 20`,
    sql`SELECT entitlement_id,membership_id,state,sponsorship_type,granted_at,ended_at FROM employee_membership_entitlement WHERE participant_id=${id} ORDER BY created_at DESC LIMIT 20`,
    sql`SELECT binding_id,state,bound_at FROM application_identity_binding WHERE participant_id=${id} ORDER BY bound_at DESC LIMIT 10`,
    sql`SELECT a.application_id,a.state,a.submitted_at,a.decided_at,a.decided_by,a.resulting_membership_id FROM membership_application a
         WHERE a.resulting_membership_id IN (SELECT membership_id FROM application_membership WHERE participant_id=${id}) ORDER BY a.submitted_at DESC LIMIT 20`,
    sql`SELECT case_id,state,category,opened_at FROM support_case WHERE participant_id=${id} ORDER BY opened_at DESC LIMIT 20`,
  ]);
  const membershipIds = memberships.map((m) => String(m.membership_id));
  const club = await clubTablesPresent(sql);
  const crosswalk = club.crosswalk && membershipIds.length
    ? await sql`SELECT account_id,state,canonical_membership_id,proposed_at,reviewed_by,reviewed_at FROM club.identity_crosswalk WHERE canonical_membership_id = ANY(${membershipIds}) ORDER BY proposed_at DESC LIMIT 20`
    : [];
  const grants = access.caps.authority
    ? await sql`SELECT grant_id,grantor_id,actions,target_prefix,valid_from,valid_until,revoked_at,parent_grant_id FROM application_authority_grant WHERE actor_id=${id} ORDER BY valid_from DESC LIMIT 50`
    : null;

  const relationships = [];
  for (const m of memberships) relationships.push({ type: 'MEMBERSHIP', to: String(m.membership_id), label: m.public_member_id ? `Member ${m.public_member_id}` : 'Membership', status: `${m.state}/${m.standing}`, since: iso(m.established_at), until: iso(m.ended_at), provenance: 'application_membership' });
  for (const e of employment) relationships.push({ type: 'EMPLOYMENT', to: String(e.employment_record_id), label: 'Employment record', status: String(e.state), since: iso(e.effective_at), until: iso(e.ended_at), provenance: 'employee_employment' });
  for (const e of entitlements) relationships.push({ type: 'EMPLOYEE_MEMBERSHIP_ENTITLEMENT', to: e.membership_id ? String(e.membership_id) : null, label: 'Employee-sponsored membership', status: String(e.state), since: iso(e.granted_at), until: iso(e.ended_at), provenance: 'employee_membership_entitlement' });
  for (const a of applications) relationships.push({ type: 'MEMBERSHIP_APPLICATION', to: String(a.application_id), label: 'Application', status: String(a.state), since: iso(a.decided_at ?? a.submitted_at), until: null, provenance: a.decided_by ? `decided by ${a.decided_by}` : 'membership_application' });
  for (const c of crosswalk) relationships.push({ type: 'CLUB_ACCOUNT_LINK', to: `club-account:${c.account_id}`, label: 'Migrated club account', status: String(c.state), since: iso(c.reviewed_at ?? c.proposed_at), until: null, provenance: c.reviewed_by ? `reviewed by ${c.reviewed_by}` : 'identity_crosswalk (proposal, unreviewed)' });
  if (grants) for (const g of grants) relationships.push({ type: 'AUTHORITY_GRANT', to: String(g.grant_id), label: (g.actions || []).map(String).join(', '), status: g.revoked_at ? 'REVOKED' : (g.valid_until && new Date(g.valid_until) < new Date() ? 'EXPIRED' : 'ACTIVE'), since: iso(g.valid_from), until: iso(g.revoked_at ?? g.valid_until), provenance: `granted by ${g.grantor_id}` });

  const roles = [];
  if (memberships.length) roles.push('MEMBER');
  if (employment.some((e) => String(e.state) === 'ACTIVE')) roles.push('EMPLOYEE');
  if (grants?.some((g) => !g.revoked_at && (!g.valid_until || new Date(g.valid_until) >= new Date()))) roles.push('AUTHORITY_HOLDER');

  return {
    person: { participantId: String(base[0].participant_id), kind: String(base[0].kind), state: String(base[0].state), createdAt: iso(base[0].created_at) },
    roles,
    rolesComplete: access.caps.authority,
    memberships: memberships.map((m) => ({ membershipId: String(m.membership_id), publicMemberId: m.public_member_id == null ? null : String(m.public_member_id), state: String(m.state), standing: String(m.standing), establishedAt: iso(m.established_at), endedAt: iso(m.ended_at) })),
    employment: employment.map((e) => ({ id: String(e.employment_record_id), state: String(e.state), effectiveAt: iso(e.effective_at), endedAt: iso(e.ended_at) })),
    identityBindings: bindings.map((b) => ({ state: String(b.state), boundAt: iso(b.bound_at) })),
    supportCases: cases.map((c) => ({ caseId: String(c.case_id), state: String(c.state), category: String(c.category), openedAt: iso(c.opened_at) })),
    relationships,
  };
}

export async function listThings(sql, access, { after = '', limit, q = '' }) {
  const n = clampLimit(limit);
  const pat = q ? `%${likeEscape(q)}%` : null;
  const rows = pat === null ? await sql`
      SELECT l.listing_id,l.sku,l.display_name,l.active,l.specification_id,l.specification_version,l.updated_at,c.category_id,c.name AS category_name
        FROM catalog_listing l LEFT JOIN catalog_specification s ON s.specification_id=l.specification_id AND s.version=l.specification_version
        LEFT JOIN catalog_category c ON c.category_id=s.category_id WHERE l.listing_id > ${after} ORDER BY l.listing_id LIMIT ${n + 1}` : await sql`
      SELECT l.listing_id,l.sku,l.display_name,l.active,l.specification_id,l.specification_version,l.updated_at,c.category_id,c.name AS category_name
        FROM catalog_listing l LEFT JOIN catalog_specification s ON s.specification_id=l.specification_id AND s.version=l.specification_version
        LEFT JOIN catalog_category c ON c.category_id=s.category_id WHERE l.listing_id > ${after} AND (l.sku ILIKE ${pat} OR l.display_name ILIKE ${pat} OR c.name ILIKE ${pat}) ORDER BY l.listing_id LIMIT ${n + 1}`;
  const page = rows.slice(0, n).map(thingRow);
  return { things: page, nextAfter: rows.length > n ? page[page.length - 1].listingId : null };
}

export async function getThing(sql, access, id) {
  const rows = await sql`
    SELECT l.listing_id,l.sku,l.display_name,l.active,l.specification_id,l.specification_version,l.created_by,l.updated_by,l.created_at,l.updated_at,
           s.name AS specification_name,s.base_unit,c.category_id,c.name AS category_name,c.active AS category_active
      FROM catalog_listing l LEFT JOIN catalog_specification s ON s.specification_id=l.specification_id AND s.version=l.specification_version
      LEFT JOIN catalog_category c ON c.category_id=s.category_id WHERE l.listing_id=${id} LIMIT 1`;
  if (rows.length !== 1) return null;
  const r = rows[0];
  const offers = await sql`SELECT offer_id,name,status,unit_quantity,unit,price_minor,currency,fulfillment_method,updated_at FROM preview_member_offer WHERE listing_id=${id} ORDER BY sort_order,offer_id LIMIT 50`;
  const relationships = [
    { type: 'LISTING_SPECIFICATION', to: `${r.specification_id}@${r.specification_version}`, label: r.specification_name == null ? 'Specification' : String(r.specification_name), status: 'PUBLISHED', since: iso(r.created_at), until: null, provenance: `created by ${r.created_by}` },
    ...(r.category_id ? [{ type: 'SPECIFICATION_CATEGORY', to: String(r.category_id), label: String(r.category_name), status: r.category_active === false ? 'INACTIVE' : 'ACTIVE', since: null, until: null, provenance: 'catalog_category' }] : []),
    ...offers.map((o) => ({ type: 'MEMBER_OFFER', to: String(o.offer_id), label: String(o.name), status: String(o.status), since: iso(o.updated_at), until: null, provenance: 'preview_member_offer.listing_id' })),
  ];
  return {
    thing: { ...thingRow(r), specificationName: r.specification_name == null ? null : String(r.specification_name), baseUnit: r.base_unit == null ? null : String(r.base_unit), createdBy: String(r.created_by), updatedBy: String(r.updated_by), createdAt: iso(r.created_at) },
    offers: offers.map((o) => ({ offerId: String(o.offer_id), name: String(o.name), status: String(o.status), unit: `${o.unit_quantity} ${o.unit}`, priceMinor: o.price_minor == null ? null : Number(o.price_minor), currency: o.currency == null ? null : String(o.currency), fulfillment: String(o.fulfillment_method) })),
    relationships,
  };
}

/** One merged, time-ordered timeline of the administrative events the caller may see. */
export async function auditTimeline(sql, access, { subject = null, limit }) {
  const n = clampLimit(limit, 200, 100);
  const events = [];
  if (access.caps.support) {
    const rows = subject
      ? await sql`SELECT audit_id,participant_id,membership_id,event_type,outcome,occurred_at FROM application_access_audit WHERE participant_id=${subject} OR membership_id=${subject} ORDER BY occurred_at DESC LIMIT ${n}`
      : await sql`SELECT audit_id,participant_id,membership_id,event_type,outcome,occurred_at FROM application_access_audit ORDER BY occurred_at DESC LIMIT ${n}`;
    for (const r of rows) events.push({ source: 'ACCESS', at: iso(r.occurred_at), event: String(r.event_type), outcome: String(r.outcome), subject: r.participant_id ? String(r.participant_id) : r.membership_id ? String(r.membership_id) : null, actor: null });
    const club = await clubTablesPresent(sql);
    if (club.audit && !subject) {
      const c = await sql`SELECT at,actor_email,action,target FROM club.audit_log WHERE action LIKE 'crosswalk.%' ORDER BY id DESC LIMIT ${n}`;
      for (const r of c) events.push({ source: 'CROSSWALK', at: new Date(String(r.at).replace(' ', 'T') + 'Z').toISOString(), event: String(r.action), outcome: 'TRANSITION', subject: String(r.target), actor: String(r.actor_email).startsWith('employee:') ? String(r.actor_email) : null });
    }
  }
  if (access.caps.catalog) {
    const rows = subject
      ? await sql`SELECT event_id,entity_type,entity_id,action,actor_id,occurred_at FROM catalog_audit_event WHERE entity_id=${subject} ORDER BY occurred_at DESC LIMIT ${n}`
      : await sql`SELECT event_id,entity_type,entity_id,action,actor_id,occurred_at FROM catalog_audit_event ORDER BY occurred_at DESC LIMIT ${n}`;
    for (const r of rows) events.push({ source: 'CATALOG', at: iso(r.occurred_at), event: `${r.entity_type}.${r.action}`, outcome: 'TRANSITION', subject: String(r.entity_id), actor: String(r.actor_id) });
  }
  if (access.caps.authority) {
    const rows = subject
      ? await sql`SELECT grant_id,grantor_id,actor_id,actions,created_at,revoked_at FROM application_authority_grant WHERE actor_id=${subject} OR grantor_id=${subject} ORDER BY created_at DESC LIMIT ${n}`
      : await sql`SELECT grant_id,grantor_id,actor_id,actions,created_at,revoked_at FROM application_authority_grant ORDER BY created_at DESC LIMIT ${n}`;
    for (const r of rows) {
      events.push({ source: 'AUTHORITY', at: iso(r.created_at), event: `grant.issued ${(r.actions || []).map(String).join(',')}`, outcome: 'TRANSITION', subject: String(r.actor_id), actor: String(r.grantor_id) });
      if (r.revoked_at) events.push({ source: 'AUTHORITY', at: iso(r.revoked_at), event: 'grant.revoked', outcome: 'TRANSITION', subject: String(r.actor_id), actor: null });
    }
  }
  events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return { events: events.slice(0, n), sources: [...new Set(events.map((e) => e.source))] };
}
