// Shared harness: a throwaway database with every canonical migration applied, plus the real main server with the club site mounted.
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createApp } from '../../server/app.mjs';
import { mountClub } from '../../worker-app/mount.mjs';
import { migrate } from '../../scripts/migrate.mjs';
import { signEmployeeSessionToken } from '../../lib/employee-session.js';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
export const ORIGIN = 'https://club.test';
export const SECRET = 'e'.repeat(48);
export const hex = (v) => createHash('sha256').update(v).digest('hex');

import { createServer } from 'node:net';
const freePort = () => new Promise((res, rej) => { const s = createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });

/** selfOrigin: serve on a known port and use that exact origin as PUBLIC_ORIGIN, so a real browser's own Origin header passes the origin checks (no injected cookies). */
export async function startHarness({ employeeMode = 'canonical', appEnv = 'preview', accessEnabled = true, selfOrigin = false } = {}) {
  const port = selfOrigin ? await freePort() : 0; const home = selfOrigin ? `http://127.0.0.1:${port}` : ORIGIN;
  const { rewrites, redirects = [] } = JSON.parse(readFileSync(at('../../config/routes.json'), 'utf8'));
  const name = 'club_h_test_' + randomBytes(4).toString('hex');
  const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + name; const dbUrl = u.toString();
  await migrate({ connectionString: dbUrl, log: () => {} });
  const db = new pg.Pool({ connectionString: dbUrl, max: 3 });
  // the application's API handlers read process.env; a browser journey exercises them, so point them at this scratch database
  const priorDb = process.env.DATABASE_URL; if (selfOrigin) process.env.DATABASE_URL = dbUrl;
  process.env.PUBLIC_ORIGIN = home; process.env.APP_ENV = appEnv;
  const env = { APP_ENV: appEnv, SITE_PASSWORD: 'rehearsal-pw', DATABASE_URL: dbUrl, CLUB_SITE_ENABLED: 'true', PUBLIC_ORIGIN: home, MAIL_MODE: 'log', TURNSTILE_SECRET: 's', EMPLOYEE_SESSION_SECRET: SECRET, ...(accessEnabled ? { PRODUCTION_APPLICATION_ACCESS_ENABLED: 'true' } : {}) };
  // the OIDC verifier is the only stand-in: "Bearer oidc:<issuer>|<subject>" is accepted as a verified identity
  const verifyOidc = async (req) => { const m = /^Bearer oidc:([^|]+)\|(.+)$/.exec(String(req.headers.authorization || '')); return m ? { ok: true, principal: { issuer: m[1], subject: m[2] } } : { ok: false, status: 401, error: 'OIDC_INVALID' }; };
  const ext = await mountClub(env, { employeeMode, verifyOidc });
  const server = createApp({ env, apiDir: at('../../api'), publicDir: at('../../public'), rewrites, redirects, extension: ext });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const g = await fetch(base + '/_site-gate', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=rehearsal-pw' });
  const gate = g.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const send = (path, { method = 'GET', headers = {}, cookie = '', origin = home, body } = {}) => fetch(base + path, { method, redirect: 'manual', body, headers: { origin, cookie: [gate, cookie].filter(Boolean).join('; '), ...(method === 'POST' && !headers['content-type'] ? { 'content-type': 'application/json' } : {}), ...headers } });
  const cookieOf = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const close = async () => { if (selfOrigin) process.env.DATABASE_URL = priorDb; server.closeAllConnections(); server.close(); await ext?.close(); await db.end(); for (let i = 0; i < 25; i++) { try { await admin.query(`DROP DATABASE IF EXISTS ${name}`); break; } catch (e) { if (i === 24) console.error('scratch database left behind:', name); await new Promise((r) => setTimeout(r, 200)); } } await admin.end(); };

  // ---- fixtures on the real canonical schema ----
  const participant = async (n, kind = 'PERSON') => db.query(`INSERT INTO application_participant(participant_id,kind) VALUES($1,$2) ON CONFLICT DO NOTHING`, ['p' + n, kind]);
  async function membership(n, { state = 'ACTIVE', standing = 'ACTIVE', email = `m${n}@example.test` } = {}) {
    await participant(n);
    await db.query(`INSERT INTO application_membership(membership_id,participant_id,state,established_at,eligibility_policy_version,eligibility_evidence_ids,public_member_id,standing) VALUES($1,$2,$3,now(),'v1',ARRAY['e'],$4,$5)`, ['m' + n, 'p' + n, state, '30000000000' + n, standing]);
    await db.query(`INSERT INTO membership_application(application_id,state,decided_at,decided_by,resulting_membership_id,full_name,email,verified_at) VALUES($1,'APPROVED',now(),$2,$3,$4,$5,now())`, ['a' + n, 'p' + n, 'm' + n, `Person ${n}`, email]);
    const token = 'wfc_' + randomBytes(24).toString('base64url');
    await db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,$2,$3,now()+interval '2 hours')`, [`member-session:${hex(token)}`, 'm' + n, 'p' + n]);
    return token;
  }
  async function employee(n, actions, { scopes = ['operator:catalog.manage'], targetPrefix = null, issuer = 'iss', subject = 'sub' + n } = {}) {
    await participant(n);
    await db.query(`INSERT INTO application_identity_binding(binding_id,issuer,subject,participant_id,scopes,state,provider_evidence_id,bound_at,bound_by) VALUES($1,$2,$3,$4,$5,'ACTIVE','ev',now(),$4)`, ['b' + n, issuer, subject, 'p' + n, scopes]);
    await db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,target_prefix,valid_from) VALUES($1,$2,$2,$3,$4,now()-interval '1 day')`, ['g' + n, 'p' + n, actions, targetPrefix]);
    return employeeSession(n, 'e' + n, { issuer, subject });
  }
  async function employeeSession(n, sid, { issuer = 'iss', subject = 'sub' + n } = {}) {
    await db.query(`INSERT INTO employee_session(session_id,participant_id,issued_at,expires_at,step_up_subject,step_up_issuer,step_up_token_iat) VALUES($1,$2,now(),now()+interval '1 hour','s','i',now())`, [sid, 'p' + n]);
    return { oidc: `Bearer oidc:${issuer}|${subject}`, session: signEmployeeSessionToken(SECRET, sid), sid };
  }
  /** Presents the employee credentials to the club entry point; returns the response (cookie on success). */
  const enterEmployee = (c, extra = {}) => send('/api/club-employee-session', { method: 'POST', headers: { authorization: c.oidc, 'x-employee-session': c.session, ...extra } });
  return { base, db, send, cookieOf, close, membership, employee, employeeSession, enterEmployee, participant };
}
