// Rehearses HOSTED mode of tests/e2e/backoffice-browser.mjs against a LOCAL scratch server, the way scripts/certify-hosted.mjs starts it: run-labelled fixtures are seeded,
// the journey runs as a child with only BASE_URL, the gate password, the run label and the fixture name, and cleanup is verified. Not hosted evidence.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { startHarness } from '../node/club-harness.mjs';
import { seedRun, cleanupRun, snapshot, runChild } from '../../scripts/certify-hosted.mjs';

const SECRET = 'q'.repeat(40); process.env.PREVIEW_API_AUTH_SECRET = SECRET;
const h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' }); process.env.DATABASE_URL = h.db.options.connectionString;
let seed = null;
try {
  const runId = randomBytes(5).toString('hex'), P = `synthetic-${runId}`;
  const before = await snapshot(h.db, P); seed = { P }; await seedRun({ db: h.db, runId, secret: SECRET, out: seed });
  const grants = (await h.db.query(`SELECT grant_id, target_prefix FROM application_authority_grant WHERE grant_id LIKE $1 ORDER BY grant_id`, [`${P}-bo-%`])).rows;
  assert.deepEqual(grants.map((g) => g.target_prefix), [null, 'catalog/'], 'one global and one scoped grant are seeded under the run label');
  const r = await runChild({ script: fileURLToPath(new URL('./backoffice-browser.mjs', import.meta.url)), env: { BASE_URL: h.base, SITE_PASSWORD: 'rehearsal-pw', SESSION_JOURNEY_LABEL: P, BACKOFFICE_GRANTEE: seed.backoffice.grantee }, secrets: [SECRET, 'rehearsal-pw'], label: 'backoffice-browser' });
  console.log(r.output.join('\n'));
  assert.equal(r.exitCode, 0, 'the hosted-mode journey passes'); assert.ok(r.output.some((l) => /backoffice-browser \(hosted\): all 8 checks passed/.test(l)), 'and prints its closing line');
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM application_authority_grant WHERE grant_id LIKE $1 AND revoked_at IS NULL`, [`${P}-bo-%`])).rows[0].n, 2, 'the read-only journey changed no grant');
  const c = await cleanupRun({ db: h.db, seed }); assert.equal(c.remaining, 0, 'cleanup removes every labelled row, grants included');
  assert.deepEqual(await snapshot(h.db, P), before, 'non-synthetic rows and digests are unchanged'); seed = null;
  console.log('ok - backoffice hosted mode, rehearsed locally: journey passes, fixtures removed, digests unchanged');
} finally { if (seed) await cleanupRun({ db: h.db, seed }).catch(() => {}); await h.close(); }
