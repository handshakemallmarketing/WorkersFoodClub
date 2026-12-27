#!/usr/bin/env node
/**
 * Prepares SYNTHETIC test identities and mints their credentials for the remote browser suite. Run it where the isolated test
 * environment's own variables exist (for example `railway run` against the test environment, or a shell on the test service),
 * so no secret is ever pasted, committed or sent anywhere:
 *
 *   node scripts/seed-test-credentials.mjs            # prints two lines: MEMBER_TEST_TOKEN=... and EMPLOYEE_TEST_TOKEN=...
 *   eval "$(node scripts/seed-test-credentials.mjs)"  # puts them in the current shell only
 *
 * Guards: refuses unless APP_ENV is exactly "preview" (the isolated test environment), requires DATABASE_URL and
 * PREVIEW_API_AUTH_SECRET (>= 32 chars), and only ever writes rows whose ids start with "synthetic-". It never touches an existing
 * membership, never sends email, and never prints anything but the two tokens (to stdout). Re-running adds a fresh member session and
 * a fresh employee token; the synthetic member and its number stay the same.
 *   member    : ACTIVE synthetic membership with a fixed 12-digit number, one member session (2 hours)
 *   employee  : existing preview API token, scope operator:catalog.manage only, 10 minutes, no membership, no grant, no database row
 */
import { createHash, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { mintPreviewApiToken } from '../lib/preview-api-auth.js';

export const SYNTHETIC_MEMBER_NUMBER = '399000000001';

export async function seed({ env = process.env, now = Date.now() } = {}) {
  if (env.APP_ENV !== 'preview') throw new Error('refusing: APP_ENV must be "preview" (the isolated test environment)');
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const secret = env.PREVIEW_API_AUTH_SECRET;
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('PREVIEW_API_AUTH_SECRET (>= 32 chars) is required');
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 1 });
  const memberToken = 'wfc_' + randomBytes(24).toString('base64url');
  try {
    await pool.query('BEGIN');
    await pool.query(`INSERT INTO application_participant(participant_id,kind) VALUES('synthetic-member','PERSON') ON CONFLICT DO NOTHING`);
    await pool.query(`INSERT INTO application_membership(membership_id,participant_id,state,established_at,eligibility_policy_version,eligibility_evidence_ids,public_member_id,standing)
      VALUES('synthetic-membership','synthetic-member','ACTIVE',now(),'synthetic',ARRAY['synthetic'],$1,'ACTIVE') ON CONFLICT DO NOTHING`, [SYNTHETIC_MEMBER_NUMBER]);
    await pool.query(`INSERT INTO membership_application(application_id,state,decided_at,decided_by,resulting_membership_id,full_name,email,verified_at)
      VALUES('synthetic-application','APPROVED',now(),'synthetic-member','synthetic-membership','Synthetic Member','synthetic-member@example.invalid',now()) ON CONFLICT DO NOTHING`);
    const m = (await pool.query(`SELECT public_member_id, state, standing FROM application_membership WHERE membership_id='synthetic-membership'`)).rows[0];
    if (!m || m.public_member_id !== SYNTHETIC_MEMBER_NUMBER || m.state !== 'ACTIVE') throw new Error('the synthetic membership exists but is not in the expected state; leaving it alone');
    await pool.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,'synthetic-membership','synthetic-member',now()+interval '2 hours')`, ['member-session:' + createHash('sha256').update(memberToken).digest('hex')]);
    await pool.query('COMMIT');
  } catch (e) { await pool.query('ROLLBACK').catch(() => {}); throw e; } finally { await pool.end(); }
  const iat = Math.floor(now / 1000);
  const employeeToken = mintPreviewApiToken({ secret, subject: 'synthetic-employee', actorId: 'synthetic-employee', scopes: ['operator:catalog.manage'], issuedAt: iat, expiresAt: iat + 600 });
  return { memberToken, employeeToken };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try { const t = await seed(); console.log(`MEMBER_TEST_TOKEN=${t.memberToken}\nEMPLOYEE_TEST_TOKEN=${t.employeeToken}`); }
  catch (e) { console.error('seed-test-credentials:', e.message); process.exitCode = 1; }
}
