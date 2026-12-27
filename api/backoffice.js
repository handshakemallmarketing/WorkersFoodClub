// Backoffice read API: one GET endpoint, permission-scoped server-side, no writes. Authorization is the existing
// canonical boundary (requireApplicationAuth): live grants, live employee session, production-access gate,
// preview-token verifier outside production. See docs/consolidation/BACKOFFICE.md.
import { tierOf } from '../dist/packages/authority/src/hierarchy.js';
import { ID_PATTERN, resolveBackofficeAccess, resolveAuthority, search, listPeople, getPerson, listThings, getThing, auditTimeline } from '../lib/backoffice.js';

const VIEWS = new Set(['capabilities', 'search', 'people', 'person', 'things', 'thing', 'audit']);
const fail = (res, status, error) => { res.setHeader('Cache-Control', 'no-store'); return res.status(status).json({ ok: false, error }); };
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '');

export default async function handler(req, res, options = {}) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return fail(res, 405, 'METHOD_NOT_ALLOWED'); }
  const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const view = clean(q.view, 20) || 'capabilities';
  if (!VIEWS.has(view)) return fail(res, 400, 'VIEW_UNKNOWN');

  let sql = options.sql;
  try {
    const access = await resolveBackofficeAccess(req, options);
    if (!access.principal) return fail(res, access.refusal?.status || 403, access.refusal?.error || 'FORBIDDEN');
    if (!sql) {
      const cs = options.databaseUrl || process.env.DATABASE_URL;
      if (!cs) return fail(res, 503, 'DATABASE_URL_MISSING');
      const { neon } = await import('@wfc/db');
      sql = neon(cs, { fetchOptions: { signal: AbortSignal.timeout(5000) } });
    }
    access.caps.authority = await resolveAuthority(sql, access, tierOf);
    const allowed = { people: access.caps.support, things: access.caps.catalog };
    res.setHeader('Cache-Control', 'no-store');

    const id = clean(q.id, 160);
    const needSupport = view === 'people' || view === 'person';
    const needCatalog = view === 'things' || view === 'thing';
    if (needSupport && !access.caps.support) return fail(res, 403, 'BACKOFFICE_PEOPLE_NOT_PERMITTED');
    if (needCatalog && !access.caps.catalog) return fail(res, 403, 'BACKOFFICE_THINGS_NOT_PERMITTED');

    if (view === 'capabilities') return res.status(200).json({ ok: true, can: { people: allowed.people, things: allowed.things, audit: allowed.people || allowed.things, roles: access.caps.authority } });
    if (view === 'search') {
      const query = clean(q.q, 64);
      if (query.length < 2) return fail(res, 400, 'QUERY_TOO_SHORT');
      return res.status(200).json({ ok: true, ...(await search(sql, access, query)) });
    }
    if (view === 'people') return res.status(200).json({ ok: true, ...(await listPeople(sql, access, { after: clean(q.after, 160), limit: q.limit, q: clean(q.q, 64) })) });
    if (view === 'things') return res.status(200).json({ ok: true, ...(await listThings(sql, access, { after: clean(q.after, 160), limit: q.limit, q: clean(q.q, 64) })) });
    if (view === 'person' || view === 'thing') {
      if (!ID_PATTERN.test(id)) return fail(res, 400, 'ID_INVALID');
      const found = view === 'person' ? await getPerson(sql, access, id) : await getThing(sql, access, id);
      if (!found) return fail(res, 404, 'NOT_FOUND');
      return res.status(200).json({ ok: true, ...found });
    }
    // audit: only the sources the caller's permissions cover are queried at all
    if (!allowed.people && !allowed.things) return fail(res, 403, 'BACKOFFICE_AUDIT_NOT_PERMITTED');
    const subject = id || null;
    if (subject && !ID_PATTERN.test(subject)) return fail(res, 400, 'ID_INVALID');
    return res.status(200).json({ ok: true, ...(await auditTimeline(sql, access, { subject, limit: q.limit })) });
  } catch (error) {
    console.error('Backoffice read failed', { name: error?.name, code: error?.code, message: error?.message });
    return fail(res, 503, 'BACKOFFICE_READ_FAILED');
  }
}
