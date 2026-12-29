// Backoffice read model. Read-only views over EXISTING canonical records (participants, memberships, grants,
// catalog, crosswalk, audit). No table of its own, no new write path. Every function takes the capability set
// resolved server-side and returns nothing for a class the caller may not see.
//
// Grant liveness is ONE definition, identical to lib/application-principal-binding.js and api/authority-directory.js:
//   valid_from<=now() AND (valid_until IS NULL OR valid_until>=now()) AND (revoked_at IS NULL OR revoked_at>now())
// (a revocation dated in the future stays effective until that moment). The sql wrapper binds every interpolation as a
// parameter, so the predicate is written out in each static statement; tests/node/backoffice.test.mjs asserts that the
// source carries it verbatim wherever grants are tested for liveness.
import { requireApplicationAuth } from './application-auth.js';
import { isPreviewLikeEnvironment } from './preview-api-auth.js';
import { CATALOG_CAPABLE_OPERATORS, OPERATOR_ADMIN_ACTOR_ID, OPERATOR_CATALOG_SCOPE } from './operator-tiers.js';

export const SUPPORT_SCOPE = 'operator:support.manage';
export const CANONICAL_GRANT_LIVENESS = 'valid_from<=now() AND (valid_until IS NULL OR valid_until>=now()) AND (revoked_at IS NULL OR revoked_at>now())';
const CAPABILITIES = Object.freeze({
  support: { scope: SUPPORT_SCOPE, operators: [OPERATOR_ADMIN_ACTOR_ID] },
  catalog: { scope: OPERATOR_CATALOG_SCOPE, operators: CATALOG_CAPABLE_OPERATORS },
});

const PAGE = 20;
const iso = (v) => { if (v == null) return null; const d = v instanceof Date ? v : new Date(v); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
/** club.audit_log.at is TEXT ("YYYY-MM-DD HH:MM:SS", UTC). A malformed value yields null, never an exception. */
const clubTime = (v) => { if (v == null) return null; const t = String(v).trim().replace(' ', 'T'); const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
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

/**
 * Roster, grant and role detail needs support capability plus a live GLOBAL (target_prefix IS NULL) Owner or Admin marker,
 * as the canonical principal lookup requires for any scope. tierOf is trusted only for its two explicit elevated answers;
 * any other return value, including a future tier name, denies. Errors propagate (the handler answers 503): a failed
 * lookup is never read as an answer.
 */
export async function resolveAuthority(sql, access, tierOf) {
  if (!access.caps.support || !access.principal) return false;
  const actorId = String(access.principal.actorId || access.principal.participantId || '');
  if (!actorId) return false;
  if (isPreviewLikeEnvironment()) return actorId === OPERATOR_ADMIN_ACTOR_ID;   // the isolated test site has no canonical grants: the preview admin operator stands in
  const rows = await sql`SELECT actions FROM application_authority_grant WHERE actor_id=${actorId} AND target_prefix IS NULL AND valid_from<=now() AND (valid_until IS NULL OR valid_until>=now()) AND (revoked_at IS NULL OR revoked_at>now())`;
  const tier = tierOf(rows.flatMap((g) => (Array.isArray(g.actions) ? g.actions.map(String) : [])));
  return tier === 'OWNER' || tier === 'ADMIN';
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

/**
 * One row per participant. The membership shown is the one that matched the query, else the ACTIVE one, else the latest;
 * a participant with several memberships therefore appears once, not once per membership. (The schema allows several:
 * only ACTIVE is unique per participant.)
 */
export async function search(sql, access, query) {
  const out = { available: Object.entries({ people: access.caps.support, things: access.caps.catalog }).filter(([, v]) => v).map(([k]) => k) };
  const pat = `%${likeEscape(query)}%`; const prefix = `${likeEscape(query)}%`;
  if (access.caps.support) {
    const rows = await sql`
      SELECT * FROM (
        SELECT DISTINCT ON (p.participant_id) p.participant_id,p.kind,p.state,m.membership_id,m.public_member_id,m.state AS membership_state,m.standing,e.state AS employment_state
          FROM application_participant p
          LEFT JOIN application_membership m ON m.participant_id=p.participant_id
          LEFT JOIN LATERAL (SELECT state FROM employee_employment y WHERE y.participant_id=p.participant_id ORDER BY (y.state='ACTIVE') DESC, y.effective_at DESC, y.employment_record_id DESC LIMIT 1) e ON true
         WHERE p.participant_id ILIKE ${prefix} OR m.public_member_id ILIKE ${prefix} OR m.membership_id ILIKE ${prefix}
         ORDER BY p.participant_id, (m.public_member_id ILIKE ${prefix} OR m.membership_id ILIKE ${prefix}) DESC, (m.state='ACTIVE') DESC, m.established_at DESC NULLS LAST, m.membership_id DESC NULLS LAST
      ) t ORDER BY participant_id LIMIT ${PAGE + 1}`;
    out.people = rows.slice(0, PAGE).map(personRow);
    out.peopleTruncated = rows.length > PAGE;
  }
  if (access.caps.catalog) {
    const rows = await sql`
      SELECT l.listing_id,l.sku,l.display_name,l.active,l.specification_id,l.specification_version,l.updated_at,c.category_id,c.name AS category_name
        FROM catalog_listing l LEFT JOIN catalog_specification s ON s.specification_id=l.specification_id AND s.version=l.specification_version
        LEFT JOIN catalog_category c ON c.category_id=s.category_id
       WHERE l.sku ILIKE ${pat} OR l.display_name ILIKE ${pat} OR l.listing_id ILIKE ${prefix} OR c.name ILIKE ${pat}
       ORDER BY l.listing_id LIMIT ${PAGE + 1}`;
    out.things = rows.slice(0, PAGE).map(thingRow);
    out.thingsTruncated = rows.length > PAGE;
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
        LEFT JOIN LATERAL (SELECT * FROM application_membership x WHERE x.participant_id=p.participant_id ORDER BY (x.state='ACTIVE') DESC, x.established_at DESC, x.membership_id DESC LIMIT 1) m ON true
        LEFT JOIN LATERAL (SELECT state FROM employee_employment y WHERE y.participant_id=p.participant_id ORDER BY (y.state='ACTIVE') DESC, y.effective_at DESC, y.employment_record_id DESC LIMIT 1) e ON true
       WHERE p.participant_id > ${after} ORDER BY p.participant_id LIMIT ${n + 1}` : await sql`
      SELECT p.participant_id,p.kind,p.state,m.membership_id,m.public_member_id,m.state AS membership_state,m.standing,e.state AS employment_state
        FROM application_participant p
        LEFT JOIN LATERAL (SELECT * FROM application_membership x WHERE x.participant_id=p.participant_id ORDER BY (x.state='ACTIVE') DESC, x.established_at DESC, x.membership_id DESC LIMIT 1) m ON true
        LEFT JOIN LATERAL (SELECT state FROM employee_employment y WHERE y.participant_id=p.participant_id ORDER BY (y.state='ACTIVE') DESC, y.effective_at DESC, y.employment_record_id DESC LIMIT 1) e ON true
       WHERE p.participant_id > ${after}
         AND (p.participant_id ILIKE ${filter} OR EXISTS (SELECT 1 FROM application_membership z WHERE z.participant_id=p.participant_id AND (z.public_member_id ILIKE ${filter} OR z.membership_id ILIKE ${filter})))
       ORDER BY p.participant_id LIMIT ${n + 1}`;
  const page = result.slice(0, n).map(personRow);
  return { people: page, nextAfter: result.length > n ? page[page.length - 1].participantId : null };
}

export async function getPerson(sql, access, id) {
  const base = await sql`SELECT participant_id,kind,state,created_at FROM application_participant WHERE participant_id=${id} LIMIT 1`;
  if (base.length !== 1) return null;
  const L = PAGE + 1;
  const [memberships, employment, entitlements, bindings, applications, cases, counts] = await Promise.all([
    sql`SELECT membership_id,public_member_id,state,standing,established_at,ended_at FROM application_membership WHERE participant_id=${id} ORDER BY established_at DESC, membership_id DESC LIMIT ${L}`,
    sql`SELECT employment_record_id,state,effective_at,ended_at FROM employee_employment WHERE participant_id=${id} ORDER BY effective_at DESC, employment_record_id DESC LIMIT ${L}`,
    sql`SELECT entitlement_id,membership_id,state,sponsorship_type,granted_at,ended_at FROM employee_membership_entitlement WHERE participant_id=${id} ORDER BY created_at DESC, entitlement_id DESC LIMIT ${L}`,
    sql`SELECT binding_id,state,bound_at FROM application_identity_binding WHERE participant_id=${id} ORDER BY bound_at DESC, binding_id DESC LIMIT ${L}`,
    sql`SELECT a.application_id,a.state,a.submitted_at,a.decided_at,a.decided_by,a.resulting_membership_id FROM membership_application a
         WHERE a.resulting_membership_id IN (SELECT membership_id FROM application_membership WHERE participant_id=${id}) ORDER BY a.submitted_at DESC, a.application_id DESC LIMIT ${L}`,
    sql`SELECT case_id,state,category,opened_at FROM support_case WHERE participant_id=${id} ORDER BY opened_at DESC, case_id DESC LIMIT ${L}`,
    // role facts are counted in the database, so they do not depend on the page limits above
    sql`SELECT (SELECT count(*) FROM application_membership WHERE participant_id=${id})::int AS memberships,
               (SELECT count(*) FROM application_membership WHERE participant_id=${id} AND state='ACTIVE')::int AS active_memberships,
               (SELECT count(*) FROM employee_employment WHERE participant_id=${id})::int AS employments,
               (SELECT count(*) FROM employee_employment WHERE participant_id=${id} AND state='ACTIVE')::int AS active_employments`,
  ]);
  const truncated = [];
  const cut = (name, rows) => { if (rows.length > PAGE) truncated.push(name); return rows.slice(0, PAGE); };
  const m = cut('memberships', memberships), emp = cut('employment', employment), ent = cut('entitlements', entitlements), bnd = cut('identityBindings', bindings), apps = cut('applications', applications), cs = cut('supportCases', cases);

  const membershipIds = m.map((x) => String(x.membership_id));
  const club = await clubTablesPresent(sql);
  let crosswalk = [];
  if (club.crosswalk && membershipIds.length) {
    const rows = await sql`SELECT account_id,state,canonical_membership_id,proposed_at,reviewed_by,reviewed_at FROM club.identity_crosswalk WHERE canonical_membership_id = ANY(${membershipIds}) ORDER BY proposed_at DESC, account_id DESC LIMIT ${L}`;
    crosswalk = cut('crosswalk', rows);
  }
  let grants = null; let authorityFlags = { global: 0, scoped: 0 };
  if (access.caps.authority) {
    const rows = await sql`
      SELECT grant_id,grantor_id,actions,target_prefix,valid_from,valid_until,revoked_at,parent_grant_id,
             CASE WHEN revoked_at IS NOT NULL AND revoked_at<=now() THEN 'REVOKED'
                  WHEN valid_from>now() THEN 'SCHEDULED'
                  WHEN valid_until IS NOT NULL AND valid_until<now() THEN 'EXPIRED'
                  WHEN revoked_at IS NOT NULL THEN 'ACTIVE_REVOCATION_SCHEDULED'
                  ELSE 'ACTIVE' END AS status
        FROM application_authority_grant WHERE actor_id=${id} ORDER BY valid_from DESC, grant_id DESC LIMIT ${L}`;
    grants = cut('grants', rows);
    const f = await sql`SELECT count(*) FILTER (WHERE target_prefix IS NULL)::int AS global_live, count(*) FILTER (WHERE target_prefix IS NOT NULL)::int AS scoped_live
                          FROM application_authority_grant WHERE actor_id=${id} AND valid_from<=now() AND (valid_until IS NULL OR valid_until>=now()) AND (revoked_at IS NULL OR revoked_at>now())`;
    authorityFlags = { global: f[0]?.global_live ?? 0, scoped: f[0]?.scoped_live ?? 0 };
  }

  const relationships = [];
  for (const x of m) relationships.push({ type: 'MEMBERSHIP', to: String(x.membership_id), label: x.public_member_id ? `Member ${x.public_member_id}` : 'Membership', status: `${x.state}/${x.standing}`, since: iso(x.established_at), until: iso(x.ended_at), provenance: 'application_membership' });
  for (const x of emp) relationships.push({ type: 'EMPLOYMENT', to: String(x.employment_record_id), label: 'Employment record', status: String(x.state), since: iso(x.effective_at), until: iso(x.ended_at), provenance: 'employee_employment' });
  for (const x of ent) relationships.push({ type: 'EMPLOYEE_MEMBERSHIP_ENTITLEMENT', to: x.membership_id ? String(x.membership_id) : null, label: 'Employee-sponsored membership', status: String(x.state), since: iso(x.granted_at), until: iso(x.ended_at), provenance: 'employee_membership_entitlement' });
  for (const x of apps) relationships.push({ type: 'MEMBERSHIP_APPLICATION', to: String(x.application_id), label: 'Application', status: String(x.state), since: iso(x.decided_at ?? x.submitted_at), until: null, provenance: x.decided_by ? `decided by ${x.decided_by}` : 'membership_application' });
  for (const x of crosswalk) relationships.push({ type: 'CLUB_ACCOUNT_LINK', to: `club-account:${x.account_id}`, label: 'Migrated club account', status: String(x.state), since: iso(x.reviewed_at ?? x.proposed_at), until: null, provenance: x.reviewed_by ? `reviewed by ${x.reviewed_by}` : 'identity_crosswalk (proposal, unreviewed)' });
  if (grants) for (const g of grants) relationships.push({ type: 'AUTHORITY_GRANT', to: String(g.grant_id), label: (g.actions || []).map(String).join(', '), scope: g.target_prefix == null ? 'GLOBAL' : `TARGET:${g.target_prefix}`, status: String(g.status), since: iso(g.valid_from), until: iso(g.revoked_at ?? g.valid_until), provenance: `granted by ${g.grantor_id}${g.parent_grant_id ? `; delegated from ${g.parent_grant_id}` : ''}` });

  // current roles are facts true now; former roles are records with none current. Counted in SQL, not from the truncated pages.
  const c = counts[0] || {};
  const roles = []; const formerRoles = [];
  if ((c.active_memberships ?? 0) > 0) roles.push('MEMBER'); else if ((c.memberships ?? 0) > 0) formerRoles.push('FORMER_MEMBER');
  if ((c.active_employments ?? 0) > 0) roles.push('EMPLOYEE'); else if ((c.employments ?? 0) > 0) formerRoles.push('FORMER_EMPLOYEE');
  if (authorityFlags.global > 0) roles.push('AUTHORITY_HOLDER');
  if (authorityFlags.scoped > 0) roles.push('TARGET_SCOPED_AUTHORITY');

  return {
    person: { participantId: String(base[0].participant_id), kind: String(base[0].kind), state: String(base[0].state), createdAt: iso(base[0].created_at) },
    roles, formerRoles,
    rolesComplete: access.caps.authority,   // authority roles are listed only for callers who may see them
    memberships: m.map((x) => ({ membershipId: String(x.membership_id), publicMemberId: x.public_member_id == null ? null : String(x.public_member_id), state: String(x.state), standing: String(x.standing), establishedAt: iso(x.established_at), endedAt: iso(x.ended_at) })),
    employment: emp.map((x) => ({ id: String(x.employment_record_id), state: String(x.state), effectiveAt: iso(x.effective_at), endedAt: iso(x.ended_at) })),
    identityBindings: bnd.map((x) => ({ state: String(x.state), boundAt: iso(x.bound_at) })),
    supportCases: cs.map((x) => ({ caseId: String(x.case_id), state: String(x.state), category: String(x.category), openedAt: iso(x.opened_at) })),
    relationships,
    relationshipsComplete: truncated.length === 0,
    truncated,   // names of the sections that hold more rows than are shown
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
  const OFFER_MAX = 50;
  const offerRows = await sql`SELECT offer_id,name,status,unit_quantity,unit,price_minor,currency,fulfillment_method,updated_at FROM preview_member_offer WHERE listing_id=${id} ORDER BY sort_order,offer_id LIMIT ${OFFER_MAX + 1}`;
  const offers = offerRows.slice(0, OFFER_MAX); const truncated = offerRows.length > OFFER_MAX ? ['offers'] : [];
  const relationships = [
    { type: 'LISTING_SPECIFICATION', to: `${r.specification_id}@${r.specification_version}`, label: r.specification_name == null ? 'Specification' : String(r.specification_name), status: 'PUBLISHED', since: iso(r.created_at), until: null, provenance: `created by ${r.created_by}` },
    ...(r.category_id ? [{ type: 'SPECIFICATION_CATEGORY', to: String(r.category_id), label: String(r.category_name), status: r.category_active === false ? 'INACTIVE' : 'ACTIVE', since: null, until: null, provenance: 'catalog_category' }] : []),
    ...offers.map((o) => ({ type: 'MEMBER_OFFER', to: String(o.offer_id), label: String(o.name), status: String(o.status), since: iso(o.updated_at), until: null, provenance: 'preview_member_offer.listing_id' })),
  ];
  return {
    thing: { ...thingRow(r), specificationName: r.specification_name == null ? null : String(r.specification_name), baseUnit: r.base_unit == null ? null : String(r.base_unit), createdBy: String(r.created_by), updatedBy: String(r.updated_by), createdAt: iso(r.created_at) },
    offers: offers.map((o) => ({ offerId: String(o.offer_id), name: String(o.name), status: String(o.status), unit: `${o.unit_quantity} ${o.unit}`, priceMinor: o.price_minor == null ? null : Number(o.price_minor), currency: o.currency == null ? null : String(o.currency), fulfillment: String(o.fulfillment_method) })),
    relationships, relationshipsComplete: truncated.length === 0, truncated,
  };
}

/** Newest first; an unparseable time sorts last; equal times fall back to source then id so the order is deterministic. */
const byTime = (a, b) => {
  if (a.at !== b.at) { if (a.at === null) return 1; if (b.at === null) return -1; return a.at < b.at ? 1 : -1; }
  if (a.source !== b.source) return a.source < b.source ? -1 : 1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
};

/**
 * One merged timeline of the administrative events the caller may see. Each source is read newest-first by its own
 * time with its own limit (limit+1 to detect truncation), so a busy source cannot push another source's recent events out
 * of the window. An entry whose timestamp cannot be parsed is kept with at:null instead of failing the timeline.
 */
export async function auditTimeline(sql, access, { subject = null, limit }) {
  const n = clampLimit(limit, 200, 100);
  const events = []; const truncatedSources = [];
  const take = (source, rows, map) => { if (rows.length > n) truncatedSources.push(source); for (const r of rows.slice(0, n)) events.push(map(r)); };
  if (access.caps.support) {
    // a person subject covers the person's own events and every event linked through any of their memberships
    const ids = subject ? (await sql`SELECT membership_id FROM application_membership WHERE participant_id=${subject}`).map((r) => String(r.membership_id)) : [];
    const rows = subject
      ? await sql`SELECT audit_id,participant_id,membership_id,event_type,outcome,occurred_at FROM application_access_audit WHERE participant_id=${subject} OR membership_id=${subject} OR membership_id = ANY(${ids}) ORDER BY occurred_at DESC, audit_id DESC LIMIT ${n + 1}`
      : await sql`SELECT audit_id,participant_id,membership_id,event_type,outcome,occurred_at FROM application_access_audit ORDER BY occurred_at DESC, audit_id DESC LIMIT ${n + 1}`;
    take('ACCESS', rows, (r) => ({ source: 'ACCESS', id: String(r.audit_id), at: iso(r.occurred_at), event: String(r.event_type), outcome: String(r.outcome), subject: r.participant_id ? String(r.participant_id) : r.membership_id ? String(r.membership_id) : null, actor: null }));
    const club = await clubTablesPresent(sql);
    if (club.audit) {
      const rows2 = subject
        ? await sql`SELECT id,at,actor_email,action,target FROM club.audit_log WHERE action LIKE 'crosswalk.%' AND EXISTS (SELECT 1 FROM unnest(${ids}::text[]) m WHERE starts_with(detail, 'membership ' || m || ';')) ORDER BY id DESC LIMIT ${n + 1}`
        : await sql`SELECT id,at,actor_email,action,target FROM club.audit_log WHERE action LIKE 'crosswalk.%' ORDER BY id DESC LIMIT ${n + 1}`;
      take('CROSSWALK', rows2, (r) => ({ source: 'CROSSWALK', id: String(r.id), at: clubTime(r.at), event: String(r.action), outcome: 'TRANSITION', subject: String(r.target), actor: String(r.actor_email).startsWith('employee:') ? String(r.actor_email) : null }));
    }
  }
  if (access.caps.catalog) {
    const rows = subject
      ? await sql`SELECT event_id,entity_type,entity_id,action,actor_id,occurred_at FROM catalog_audit_event WHERE entity_id=${subject} ORDER BY occurred_at DESC, event_id DESC LIMIT ${n + 1}`
      : await sql`SELECT event_id,entity_type,entity_id,action,actor_id,occurred_at FROM catalog_audit_event ORDER BY occurred_at DESC, event_id DESC LIMIT ${n + 1}`;
    take('CATALOG', rows, (r) => ({ source: 'CATALOG', id: String(r.event_id), at: iso(r.occurred_at), event: `${r.entity_type}.${r.action}`, outcome: 'TRANSITION', subject: String(r.entity_id), actor: String(r.actor_id) }));
  }
  if (access.caps.authority) {
    // issue events and revocation events are separate streams, each newest-first by its OWN time, so a grant issued long ago
    // and revoked just now is not lost behind newer issuances
    const issued = subject
      ? await sql`SELECT grant_id,grantor_id,actor_id,actions,target_prefix,created_at FROM application_authority_grant WHERE actor_id=${subject} OR grantor_id=${subject} ORDER BY created_at DESC, grant_id DESC LIMIT ${n + 1}`
      : await sql`SELECT grant_id,grantor_id,actor_id,actions,target_prefix,created_at FROM application_authority_grant ORDER BY created_at DESC, grant_id DESC LIMIT ${n + 1}`;
    take('AUTHORITY', issued, (r) => ({ source: 'AUTHORITY', id: `${r.grant_id}:issued`, at: iso(r.created_at), event: `grant.issued ${(r.actions || []).map(String).join(',')}${r.target_prefix == null ? '' : ` (target ${r.target_prefix})`}`, outcome: 'TRANSITION', subject: String(r.actor_id), actor: String(r.grantor_id) }));
    const revoked = subject
      ? await sql`SELECT grant_id,actor_id,revoked_at,(revoked_at<=now()) AS effective FROM application_authority_grant WHERE revoked_at IS NOT NULL AND (actor_id=${subject} OR grantor_id=${subject}) ORDER BY revoked_at DESC, grant_id DESC LIMIT ${n + 1}`
      : await sql`SELECT grant_id,actor_id,revoked_at,(revoked_at<=now()) AS effective FROM application_authority_grant WHERE revoked_at IS NOT NULL ORDER BY revoked_at DESC, grant_id DESC LIMIT ${n + 1}`;
    take('AUTHORITY', revoked, (r) => ({ source: 'AUTHORITY', id: `${r.grant_id}:revoked`, at: iso(r.revoked_at), event: r.effective ? 'grant.revoked' : 'grant.revocation_scheduled', outcome: 'TRANSITION', subject: String(r.actor_id), actor: null }));
  }
  events.sort(byTime);
  const shown = events.slice(0, n);
  return { events: shown, sources: [...new Set(shown.map((e) => e.source))], truncated: truncatedSources.length > 0 || events.length > n, truncatedSources: [...new Set(truncatedSources)] };
}
