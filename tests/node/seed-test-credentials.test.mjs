import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { migrate } from '../../scripts/migrate.mjs';
import { seed, SYNTHETIC_MEMBER_NUMBER } from '../../scripts/seed-test-credentials.mjs';
import { verifyPreviewApiToken } from '../../lib/preview-api-auth.js';

test('seeding is guarded, idempotent, synthetic-only, and mints credentials the real checks accept', async () => {
  const name = 'seed_t_' + Math.random().toString(16).slice(2, 8);
  const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 }); await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + name; const url = u.toString();
  try {
    await migrate({ connectionString: url, log: () => {} });
    const env = { APP_ENV: 'preview', DATABASE_URL: url, PREVIEW_API_AUTH_SECRET: 'z'.repeat(40) };
    await assert.rejects(seed({ env: { ...env, APP_ENV: 'production' } }), /refusing/);
    await assert.rejects(seed({ env: { ...env, APP_ENV: undefined } }), /refusing/);
    await assert.rejects(seed({ env: { ...env, PREVIEW_API_AUTH_SECRET: 'short' } }), /PREVIEW_API_AUTH_SECRET/);
    const a = await seed({ env }); const b = await seed({ env });
    assert.notEqual(a.memberToken, b.memberToken);
    const db = new pg.Pool({ connectionString: url, max: 1 });
    assert.equal((await db.query('SELECT count(*)::int n FROM application_membership')).rows[0].n, 1);
    assert.equal((await db.query('SELECT count(*)::int n FROM member_session')).rows[0].n, 2);
    assert.equal((await db.query(`SELECT public_member_id p FROM application_membership`)).rows[0].p, SYNTHETIC_MEMBER_NUMBER);
    assert.equal((await db.query(`SELECT count(*)::int n FROM application_participant WHERE participant_id NOT LIKE 'synthetic-%'`)).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int n FROM application_authority_grant')).rows[0].n, 0, 'no employee authority is created');
    await db.end();
    process.env.APP_ENV = 'preview'; process.env.PREVIEW_API_AUTH_SECRET = env.PREVIEW_API_AUTH_SECRET;
    const req = { headers: { authorization: 'Bearer ' + a.employeeToken } };
    assert.equal(verifyPreviewApiToken(req, 'operator:catalog.manage').ok, true);
    assert.equal(verifyPreviewApiToken(req, 'operator:support.manage').ok, false);
  } finally { await new Promise((r) => setTimeout(r, 300)); await admin.query(`DROP DATABASE IF EXISTS ${name}`).catch(() => {}); await admin.end(); }
});
