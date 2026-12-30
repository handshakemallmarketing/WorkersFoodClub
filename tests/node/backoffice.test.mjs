// Backoffice foundation: permission-scoped, read-only views over existing canonical records. Real server, real migrated database.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test, { before, after } from 'node:test';
import { mintPreviewApiToken } from '../../lib/preview-api-auth.js';
import { OPERATOR_ADMIN_ACTOR_ID } from '../../lib/operator-tiers.js';
import { resolveAuthority } from '../../lib/backoffice.js';
import { tierOf } from '../../dist/packages/authority/src/hierarchy.js';
import backofficeHandler from '../../api/backoffice.js';
import { startHarness } from './club-harness.mjs';

const SECRET = 'q'.repeat(40);
let h; let savedDb;
before(async () => {
  process.env.PREVIEW_API_AUTH_SECRET = SECRET;
  h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
  savedDb = process.env.DATABASE_URL; process.env.DATABASE_URL = h.db.options.connectionString;   // the API handlers read process.env: point them at the harness database
  const db = h.db;
  // people: a plain member, an employee with NO membership, and one person holding all three roles
  await h.membership(1); await h.participant(2);
  await db.query(`INSERT INTO employee_employment(employment_record_id,participant_id,state,evidence_id,effective_at) VALUES('emp2','p2','ACTIVE','ev',now())`);
  await h.membership(3);
  await db.query(`INSERT INTO employee_employment(employment_record_id,participant_id,state,evidence_id,effective_at) VALUES('emp3','p3','ACTIVE','ev',now())`);
  await db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,valid_from) VALUES('g3','p2','p3',ARRAY['operator:support.manage'],now()-interval '1 day')`);
  await db.query(`INSERT INTO application_identity_binding(binding_id,issuer,subject,participant_id,scopes,state,provider_evidence_id,bound_at,bound_by) VALUES('b3','iss','secret-subject-3','p3',ARRAY['operator:support.manage'],'ACTIVE','ev',now(),'p3')`);
  await db.query(`INSERT INTO application_access_audit(audit_id,participant_id,membership_id,event_type,outcome) VALUES('au1','p1','m1','MEMBERSHIP_SUBSCRIPTION_SETTLED','TRANSITION')`);
  // things: category -> specification -> listing -> offer, with a catalog audit event
  await db.query(`INSERT INTO catalog_category(category_id,name,created_by,updated_by) VALUES('cat-1','Grains','t','t')`);
  await db.query(`INSERT INTO catalog_specification(specification_id,version,name,base_unit,category_id,created_by) VALUES('spec-1',1,'Rice 5kg','bag','cat-1','t')`);
  await db.query(`INSERT INTO catalog_listing(listing_id,sku,specification_id,specification_version,display_name,created_by,updated_by) VALUES('lst-1','RICE-5','spec-1',1,'Jasmine rice','t','t')`);
  await db.query(`INSERT INTO catalog_audit_event(event_id,entity_type,entity_id,action,actor_id) VALUES('ev1','LISTING','lst-1','CREATE','actor-x')`);
  await db.query(`INSERT INTO preview_member_offer(offer_id,name,description,unit_quantity,unit,price_minor,currency,fulfillment_method,status,listing_id,demand_qualification_bps) VALUES('off-1','Rice drop','d',1,'bag',12000,'GHS','PICKUP','OPEN','lst-1',3000)`);
  // migrated club account links: one human-confirmed, one only proposed
  await db.query(`INSERT INTO club.users(id,name,email,pw_hash,pw_salt,email_verified) OVERRIDING SYSTEM VALUE VALUES(901,'A','confirmed@example.test','x','y',1),(902,'B','proposed@example.test','x','y',1)`);
  await db.query(`INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason,reviewed_by,reviewed_at) VALUES(901,'CONFIRMED','m1','verified','employee:p3',now())`);
  await db.query(`INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason) VALUES(902,'PROPOSED','m3','unique verified match')`);
});
after(async () => { process.env.DATABASE_URL = savedDb; await h?.close(); delete process.env.PREVIEW_API_AUTH_SECRET; });

const token = (scopes, { actorId = OPERATOR_ADMIN_ACTOR_ID, iat = Math.floor(Date.now() / 1000), exp = iat + 600 } = {}) => mintPreviewApiToken({ secret: SECRET, subject: 'synthetic', actorId, scopes, issuedAt: iat, expiresAt: exp });
const get = async (qs, t) => { const r = await h.send('/api/backoffice' + qs, { headers: t ? { authorization: 'Bearer ' + t } : {} }); return { status: r.status, body: await r.json().catch(() => ({})), raw: null }; };
const SUPPORT = () => token(['operator:support.manage']);
const CATALOG = () => token(['operator:catalog.manage']);
const BOTH = () => token(['operator:support.manage', 'operator:catalog.manage']);
const text = (o) => JSON.stringify(o);

test('no credential, a forged, an expired or an unrelated-scope credential gets nothing', async () => {
  assert.equal((await get('?view=capabilities')).status, 401);
  assert.equal((await get('?view=people', SUPPORT().slice(0, -3) + 'abc')).status, 401);
  const now = Math.floor(Date.now() / 1000);
  assert.equal((await get('?view=people', token(['operator:support.manage'], { iat: now - 4000, exp: now - 3000 }))).status, 401);
  assert.equal((await get('?view=people', token(['member:profile.read']))).status, 403);
  assert.equal((await get('?view=people', 'wfc_' + 'a'.repeat(30))).status, 401);
  const post = await h.send('/api/backoffice?view=people', { method: 'POST', headers: { authorization: 'Bearer ' + SUPPORT() }, body: '{}' });
  assert.equal(post.status, 405, 'read-only: no write verb exists');
});

test('catalog authority sees things and their audit, and nothing about people (server-side)', async () => {
  const c = await get('?view=capabilities', CATALOG()); assert.deepEqual(c.body.can, { people: false, things: true, audit: true, roles: false });
  assert.equal((await get('?view=people', CATALOG())).status, 403);
  assert.equal((await get('?view=person&id=p1', CATALOG())).status, 403);
  const s = await get('?view=search&q=rice', CATALOG());
  assert.equal(s.status, 200); assert.ok(!('people' in s.body), 'no people key, no people count'); assert.equal(s.body.things[0].sku, 'RICE-5');
  const sp = await get('?view=search&q=p1', CATALOG()); assert.ok(!('people' in sp.body) && sp.body.things.length === 0, 'a person id finds nothing for a catalog-only caller');
  const a = await get('?view=audit', CATALOG()); assert.deepEqual(a.body.sources, ['CATALOG']);
  assert.ok(!/p1|m1|MEMBERSHIP/.test(text(a.body)), 'no membership audit leaks into the catalog timeline');
});

test('support authority sees people and their audit, and nothing about things', async () => {
  const c = await get('?view=capabilities', SUPPORT()); assert.equal(c.body.can.people, true); assert.equal(c.body.can.things, false);
  assert.equal((await get('?view=things', SUPPORT())).status, 403);
  assert.equal((await get('?view=thing&id=lst-1', SUPPORT())).status, 403);
  const s = await get('?view=search&q=Rice', SUPPORT()); assert.ok(!('things' in s.body));
  const a = await get('?view=audit', SUPPORT()); assert.ok(!a.body.sources.includes('CATALOG'));
});

test('a person is found by member number and shows the canonical immutable number, standing and roles', async () => {
  const num = (await h.db.query(`SELECT public_member_id FROM application_membership WHERE membership_id='m1'`)).rows[0].public_member_id;
  const s = await get('?view=search&q=' + num, SUPPORT()); assert.equal(s.body.people.length, 1); assert.equal(s.body.people[0].publicMemberId, num);
  const d = await get('?view=person&id=p1', SUPPORT());
  assert.equal(d.status, 200); assert.equal(d.body.memberships[0].publicMemberId, num); assert.deepEqual(d.body.roles, ['MEMBER']);
  const types = d.body.relationships.map((r) => r.type); assert.ok(types.includes('MEMBERSHIP') && types.includes('MEMBERSHIP_APPLICATION') && types.includes('CLUB_ACCOUNT_LINK'));
});

test('one person can hold several roles without a duplicate identity; employee access needs no membership', async () => {
  const before = (await h.db.query('SELECT count(*)::int n FROM application_participant')).rows[0].n;
  const multi = await get('?view=person&id=p3', SUPPORT());
  assert.deepEqual(multi.body.roles, ['MEMBER', 'EMPLOYEE', 'AUTHORITY_HOLDER']); assert.equal(multi.body.rolesComplete, true);
  const emp = await get('?view=person&id=p2', SUPPORT());
  assert.deepEqual(emp.body.roles, ['EMPLOYEE']); assert.equal(emp.body.memberships.length, 0);
  assert.equal((await h.db.query('SELECT count(*)::int n FROM application_participant')).rows[0].n, before, 'reading creates nothing');
  const list = await get('?view=people', SUPPORT()); assert.equal(list.body.people.filter((p) => p.participantId === 'p3').length, 1);
});

test('relationship provenance: confirmed link names its reviewer; a proposal is shown as unreviewed; no contact data or credentials appear', async () => {
  const d1 = await get('?view=person&id=p1', SUPPORT()); const l1 = d1.body.relationships.find((r) => r.type === 'CLUB_ACCOUNT_LINK');
  assert.equal(l1.status, 'CONFIRMED'); assert.match(l1.provenance, /reviewed by employee:p3/);
  const d3 = await get('?view=person&id=p3', SUPPORT()); const l3 = d3.body.relationships.find((r) => r.type === 'CLUB_ACCOUNT_LINK');
  assert.equal(l3.status, 'PROPOSED'); assert.match(l3.provenance, /unreviewed/);
  for (const d of [d1, d3, await get('?view=people', SUPPORT()), await get('?view=search&q=p', SUPPORT())]) {
    assert.ok(!/secret-subject|example\.test|password|x"/.test(text(d.body)), 'no identity subject, email or password material in any view');
  }
});

test('grant and role detail is shown only with authority-level permission', async () => {
  // the authority rule on a canonical (non-preview) principal: an ordinary OPERATOR tier is refused, ADMIN and OWNER are allowed
  const prev = process.env.APP_ENV; process.env.APP_ENV = 'production';
  try {
    const sql = (strings, ...v) => h.db.query(strings.reduce((a, s, i) => a + '$' + i + s), v).then((r) => r.rows);
    const as = (actorId) => ({ caps: { support: true }, principal: { actorId } });
    assert.equal(await resolveAuthority(sql, as('p3'), tierOf), false, 'support-only grant is the OPERATOR tier');
    await h.db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,valid_from) VALUES('gA','p1','p1',ARRAY['authority:admin'],now()-interval '1 day'),('gO','p1','p2',ARRAY['authority:owner'],now()-interval '1 day')`);
    assert.equal(await resolveAuthority(sql, as('p1'), tierOf), true); assert.equal(await resolveAuthority(sql, as('p2'), tierOf), true);
    await h.db.query(`UPDATE application_authority_grant SET revoked_at=now() WHERE grant_id='gA'`);
    assert.equal(await resolveAuthority(sql, as('p1'), tierOf), false, 'a revoked grant stops authority at once (live check)');
    assert.equal(await resolveAuthority(sql, { caps: { support: false }, principal: { actorId: 'p2' } }, tierOf), false, 'no support capability, no authority view');
  } finally { process.env.APP_ENV = prev; await h.db.query(`DELETE FROM application_authority_grant WHERE grant_id IN ('gA','gO')`); }
});

test('things: list, detail, offers and provenance; search treats wildcards literally', async () => {
  const d = await get('?view=thing&id=lst-1', CATALOG());
  assert.equal(d.status, 200); assert.equal(d.body.thing.categoryName, 'Grains'); assert.equal(d.body.offers[0].offerId, 'off-1');
  assert.deepEqual(d.body.relationships.map((r) => r.type).sort(), ['LISTING_SPECIFICATION', 'MEMBER_OFFER', 'SPECIFICATION_CATEGORY']);
  assert.ok(d.body.relationships.some((r) => /created by t/.test(r.provenance)));
  const list = await get('?view=things&q=jasmine', CATALOG()); assert.equal(list.body.things.length, 1);
  assert.equal((await get('?view=search&q=%25_', CATALOG())).body.things.length, 0, '% and _ are not wildcards from the caller');
  const t = await get('?view=audit&id=lst-1', CATALOG()); assert.equal(t.body.events[0].event, 'LISTING.CREATE');
});

test('audit timeline merges only permitted sources, newest first, per subject', async () => {
  const both = await get('?view=audit', BOTH()); assert.ok(both.body.sources.includes('ACCESS') && both.body.sources.includes('CATALOG'));
  const times = both.body.events.map((e) => e.at); assert.deepEqual(times, [...times].sort().reverse());
  const one = await get('?view=audit&id=p1', SUPPORT()); assert.ok(one.body.events.every((e) => e.subject === 'p1' || e.subject === 'm1'));
});

test('invalid input is refused; unknown records are 404; paging is bounded and stable', async () => {
  assert.equal((await get('?view=search&q=a', SUPPORT())).status, 400);
  assert.equal((await get('?view=person&id=' + encodeURIComponent("p1';--"), SUPPORT())).status, 400);
  assert.equal((await get('?view=nope', SUPPORT())).status, 400);
  assert.equal((await get('?view=person&id=nobody', SUPPORT())).status, 404);
  assert.equal((await get('?view=thing&id=nothing', CATALOG())).status, 404);
  const first = await get('?view=people&limit=2', SUPPORT()); assert.equal(first.body.people.length, 2); assert.ok(first.body.nextAfter);
  const next = await get('?view=people&limit=2&after=' + first.body.nextAfter, SUPPORT()); assert.ok(next.body.people.every((p) => p.participantId > first.body.nextAfter));
  assert.ok((await get('?view=people&limit=100000', SUPPORT())).body.people.length <= 100);
});

test('reading changes nothing: member numbers, memberships, grants and audit are untouched', async () => {
  const snap = async () => text((await h.db.query(`SELECT (SELECT json_agg(m ORDER BY membership_id) FROM application_membership m) m,(SELECT count(*) FROM application_authority_grant) g,(SELECT count(*) FROM application_access_audit) a,(SELECT count(*) FROM club.audit_log) c`)).rows);
  const a = await snap();
  for (const q of ['?view=people', '?view=person&id=p1', '?view=things', '?view=thing&id=lst-1', '?view=audit', '?view=search&q=p1']) await get(q, BOTH());
  assert.equal(await snap(), a);
});

test('the production-access gate still governs the backoffice: disabled production access refuses before any data is read', async () => {
  const req = { method: 'GET', headers: { authorization: 'Bearer anything' }, query: { view: 'people' }, url: '/api/backoffice?view=people' };
  const res = { code: null, body: null, setHeader() { return this; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  const sql = () => { throw new Error('database must not be reached'); };
  await backofficeHandler(req, res, { env: { APP_ENV: 'production' }, sql });
  assert.notEqual(res.code, 200); assert.equal(res.body.ok, false);
});

test('the page is read-only, builds its DOM safely, and uses the shared credential layer', () => {
  const js = fs.readFileSync(new URL('../../public/backoffice.js', import.meta.url), 'utf8'), html = fs.readFileSync(new URL('../../public/backoffice.html', import.meta.url), 'utf8');
  const auth = fs.readFileSync(new URL('../../public/auth.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|eval\(|document\.write/); assert.doesNotMatch(js, /method:\s*['"](POST|PUT|PATCH|DELETE)/);
  assert.match(html, /auth\.js/); assert.match(auth, /\/api\/backoffice/); assert.match(html, /name="robots" content="noindex/);
  assert.ok(JSON.parse(fs.readFileSync(new URL('../../config/routes.json', import.meta.url), 'utf8')).rewrites.some((r) => r.source === '/backoffice'));
});
