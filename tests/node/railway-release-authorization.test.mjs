import test from 'node:test';
import assert from 'node:assert/strict';
import { assertSafeWorkflow, ACTIVATION_WORKFLOW } from '../../scripts/check-production-authorization-workflows.mjs';

const check = (run, filename = 'x.yml') => () => assertSafeWorkflow({ filename, governedSha: 'a'.repeat(40), source: `on: workflow_dispatch\njobs:\n  a:\n    steps:\n      - run: |\n          ${run}\n` });

test('no workflow may set the live release lock or switch on Railway', () => {
  for (const run of [
    'railway variables --set "PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA=$GITHUB_SHA"',
    'railway variable set PRODUCTION_APPLICATION_ACCESS_ENABLED=true',
    'curl https://backboard.railway.com/graphql/v2 -d \'{"name":"PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA"}\'',
    'railway variables \\\n          --set PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA=$SHA',
  ]) {
    assert.throws(check(run), /RAILWAY_AUTHORIZATION_WRITE_FORBIDDEN/, run);
    assert.throws(check(run, ACTIVATION_WORKFLOW), /RAILWAY_AUTHORIZATION_WRITE_FORBIDDEN/, run);
  }
});
test('a workflow holding a Railway token must be allowlisted', () => {
  assert.throws(check('echo ${{ secrets.RAILWAY_TOKEN }}'), /UNALLOWLISTED_PRODUCTION_MUTATION_WORKFLOW/);
  assert.doesNotThrow(check('echo hello'));
});
