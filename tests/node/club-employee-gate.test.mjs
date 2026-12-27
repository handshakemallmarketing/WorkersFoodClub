// The club employee entry honours the same production-access switch as /api/employee-session: while it is off, nothing is admitted.
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { startHarness } from './club-harness.mjs';

let h;
before(async () => { h = await startHarness({ employeeMode: 'canonical', accessEnabled: false }); });
after(async () => { await h?.close(); });

test('with production application access disabled, valid employee credentials are refused and no binding is stored', async () => {
  const cred = await h.employee(1, ['authority:owner']);
  const r = await h.enterEmployee(cred);
  assert.equal(r.status, 503); assert.equal((await r.json()).error, 'PRODUCTION_APPLICATION_ACCESS_DISABLED');
  assert.equal((await h.db.query('SELECT count(*)::int n FROM club.employee_access')).rows[0].n, 0);
  assert.equal((await h.send('/admin/items')).status, 404);
});
