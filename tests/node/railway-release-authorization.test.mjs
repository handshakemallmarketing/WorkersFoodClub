import test from 'node:test';
import assert from 'node:assert/strict';
import { assertNoRetiredProviderOperations, assertSafeWorkflow, ACTIVATION_WORKFLOW } from '../../scripts/check-production-authorization-workflows.mjs';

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

test('Railway release workflows reject direct retired-provider operations and credentials', () => {
  for (const source of [
    'run: vercel deploy --prod',
    'run: curl https://api.vercel.com/v10/projects/project/env',
    'run: node -e "fetch(\'https://workers-food-club.vercel.app/api/build-info\')"',
    'env:\n  VERCEL_TOKEN: ${{ secrets.VERCEL_TOKEN }}',
  ]) {
    assert.throws(
      () => assertNoRetiredProviderOperations({
        filename: 'railway-production-access-containment.yml',
        source,
      }),
      /RETIRED_PROVIDER_OPERATION_IN_RAILWAY_WORKFLOW/,
      source,
    );
  }
});

test('Railway release workflows reject indirect retired-provider script calls', () => {
  assert.throws(
    () => assertNoRetiredProviderOperations({
      filename: 'railway-identity-config-preflight.yml',
      source: 'run: node scripts/wait-for-vercel-status.mjs',
    }),
    /RETIRED_PROVIDER_OPERATION_IN_RAILWAY_WORKFLOW/,
  );
});

test('Railway release workflows fail closed when their expected replacement commands are missing', () => {
  assert.throws(
    () => assertNoRetiredProviderOperations({
      filename: 'railway-production-access-containment.yml',
      source: 'on:\n  workflow_dispatch:\njobs:\n  contain:\n    steps: []\n',
    }),
    /RAILWAY_RELEASE_COMMANDS_UNVERIFIED/,
  );
});

test('manual Railway containment is not mistaken for an automatic recovery guard', () => {
  assert.throws(
    () => assertNoRetiredProviderOperations({
      filename: 'railway-production-access-containment.yml',
      source: [
        'on:',
        '  workflow_run:',
        'jobs:',
        '  contain:',
        '    steps:',
        '      - name: Show target',
        '        run: node scripts/railway-release-control.mjs dry-run',
        '      - name: Contain',
        '        run: node scripts/railway-release-control.mjs contain',
      ].join('\n'),
    }),
    /RAILWAY_RELEASE_TRIGGERS_UNVERIFIED/,
  );
});

test('retired-provider wording and safety denylists are not provider operations', () => {
  assert.doesNotThrow(() => assertNoRetiredProviderOperations({
    filename: 'railway-production-access-containment.yml',
    source: [
      '# The retired provider is not supported; reject *.vercel.app targets.',
      'on:',
      '  workflow_dispatch:',
      'jobs:',
      '  contain:',
      '    steps:',
      '      - name: Show target',
      '        run: node scripts/railway-release-control.mjs dry-run',
      '      - name: Contain',
      '        run: node scripts/railway-release-control.mjs contain',
    ].join('\n'),
  }));
  assert.doesNotThrow(() => assertNoRetiredProviderOperations({
    filename: 'scripts/railway-release-control.mjs',
    source: "if (/vercel\\.(app|com)/.test(pin.origin)) throw fail('TARGET_IS_RETIRED_HOST');",
  }));
});
