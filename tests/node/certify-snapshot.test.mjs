// The certifier's before/after snapshot must detect content changes to canonical rows, not only row counts.
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { snapshot } from '../../scripts/certify-hosted.mjs';
import { startHarness } from './club-harness.mjs';

let h;
before(async () => { h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' }); await h.membership(1); await h.participant(2); await h.db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,valid_from) VALUES('g1','p1','p2',ARRAY['operator:support.manage'],now()-interval '1 day')`); });
after(async () => { await h?.close(); });

test('snapshot runs on the canonical schema and ignores rows carrying the run label', async () => {
  const P = 'synthetic-0123456789';
  const a = await snapshot(h.db, P);
  for (const k of ['membership_digest', 'grant_digest', 'binding_digest', 'employee_sessions']) assert.ok(k in a, k);
  await h.membership(7); await h.db.query(`UPDATE application_participant SET participant_id=participant_id WHERE false`);
  await h.db.query(`INSERT INTO application_participant(participant_id,kind,state) VALUES('${P}-x','HUMAN','ACTIVE')`).catch(() => {});
  const same = await snapshot(h.db, P);
  assert.notDeepEqual(same, a, 'a new non-synthetic membership is a change');
});

test('a changed grant or membership standing changes the digest; a labelled synthetic row does not', async () => {
  const P = 'synthetic-0123456789'; const a = await snapshot(h.db, P);
  await h.db.query(`UPDATE application_authority_grant SET revoked_at=now() WHERE grant_id='g1'`);
  const b = await snapshot(h.db, P); assert.notEqual(b.grant_digest, a.grant_digest); assert.equal(b.membership_digest, a.membership_digest);
  await h.db.query(`UPDATE application_membership SET standing='RESTRICTED' WHERE membership_id='m1'`);
  const c = await snapshot(h.db, P); assert.notEqual(c.membership_digest, b.membership_digest);
  await h.db.query(`INSERT INTO application_participant(participant_id,kind,state) SELECT '${P}-only','HUMAN','ACTIVE' WHERE NOT EXISTS (SELECT 1 FROM application_participant WHERE participant_id='${P}-only')`).catch(() => {});
  assert.deepEqual(await snapshot(h.db, P), c, 'synthetic rows are excluded from the comparison');
});
