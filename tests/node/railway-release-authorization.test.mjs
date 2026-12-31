import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertNoRetiredProviderOperations, assertSafeWorkflow, mainPushTrigger, ACTIVATION_WORKFLOW } from '../../scripts/check-production-authorization-workflows.mjs';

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

test('Railway workflows reject unexpected events in all supported YAML trigger forms', () => {
  const filename = 'railway-production-access-containment.yml';
  const original = readFileSync(new URL(`../../.github/workflows/${filename}`, import.meta.url), 'utf8');
  const unexpected = [
    original.replace('\npermissions:', '\n  "push":\n    branches: [main]\npermissions:'),
    original.replace('\npermissions:', "\n  'push': {branches: [main]}\npermissions:"),
    original.replace('  workflow_dispatch:\n', '    workflow_dispatch:\n').replace('\npermissions:', '\n    push: {branches: [main]}\npermissions:'),
    original.replace(/on:\n[\s\S]*?\npermissions:/, 'on: {workflow_dispatch: {}, push: {branches: [main]}}\npermissions:'),
    original.replace(/on:\n[\s\S]*?\npermissions:/, 'on: [workflow_dispatch, push]\npermissions:'),
    original.replace(/on:\n[\s\S]*?\npermissions:/, 'on: {workflow_dispatch: {}, workflow_run: {types: [completed]}}\npermissions:'),
    original.replace(/on:\n[\s\S]*?\npermissions:/, 'on: {workflow_dispatch: {}, "p\\u0075sh": {branches: [main]}}\npermissions:'),
    original.replace(/on:\n[\s\S]*?\npermissions:/, 'on: {workflow_dispatch: invalid}\npermissions:'),
    original.replace(/on:\n[\s\S]*?\npermissions:/, 'events: &events {workflow_dispatch: {}, push: {}}\non: *events\npermissions:'),
    original.replace('\npermissions:', '\non: push\npermissions:'),
    original.replace('\npermissions:', '\n---\non: push\npermissions:'),
  ];
  assert.doesNotThrow(() => assertSafeWorkflow({ filename, source: original, governedSha: 'a'.repeat(40) }));
  for (const source of unexpected) {
    assert.throws(
      () => assertSafeWorkflow({ filename, source, governedSha: 'a'.repeat(40) }),
      /RAILWAY_RELEASE_TRIGGERS_UNVERIFIED/,
      source,
    );
  }
  assert.equal(mainPushTrigger(unexpected[0]), true);
  assert.equal(mainPushTrigger(unexpected[2]), true);
  assert.equal(mainPushTrigger(unexpected[3]), true);
});

test('Railway workflows accept equivalent manual-only YAML event syntax', () => {
  const filename = 'railway-identity-config-preflight.yml';
  const original = readFileSync(new URL(`../../.github/workflows/${filename}`, import.meta.url), 'utf8');
  for (const trigger of [
    '"on":\n    "workflow_dispatch":',
    "on: {'workflow_dispatch': {}}",
    'on: [workflow_dispatch]',
    'on: workflow_dispatch',
  ]) {
    const source = original.replace('on:\n  workflow_dispatch:', trigger);
    assert.doesNotThrow(
      () => assertSafeWorkflow({ filename, source, governedSha: 'a'.repeat(40) }),
      trigger,
    );
  }
});

test('main push detection handles quoted and flow events and fails closed on ambiguous YAML', () => {
  for (const source of [
    'on: {"push": {branches: [main]}}',
    "on:\n    'push':\n        branches: [main]",
    'on: {push: {branches-ignore: [main]}}',
    'on: {push: {branches: ["release/**"]}}',
    'on: [workflow_dispatch, push]',
    'on: workflow_dispatch\non: push',
    'events: &events {push: {}}\non: *events',
    'on: workflow_dispatch\n---\non: push',
  ]) assert.equal(mainPushTrigger(source), true, source);
  assert.equal(mainPushTrigger('on: {push: {branches: [release-only]}}'), false);
  assert.equal(mainPushTrigger('on: workflow_dispatch'), false);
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

test('Railway command allowlist rejects flow-map commands, quoted keys and unexpected actions', () => {
  const filename = 'railway-production-access-containment.yml';
  const original = readFileSync(new URL(`../../.github/workflows/${filename}`, import.meta.url), 'utf8');
  for (const extra of [
    '      - {run: echo unexpected}\n',
    '      - {"run": echo unexpected}\n',
    '      - {uses: example/unreviewed-action@v1}\n',
    '      - name: Unexpected\n        "run": echo unexpected\n',
  ]) {
    assert.throws(
      () => assertSafeWorkflow({ filename, source: original + extra, governedSha: 'a'.repeat(40) }),
      /RAILWAY_RELEASE_COMMANDS_UNVERIFIED/,
      extra,
    );
  }
});
