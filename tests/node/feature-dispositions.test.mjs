import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { BASELINE, BASELINE_TREE, inspectRegister, isSurface, main } from '../../scripts/check-feature-dispositions.mjs';

const entry = {
  path: 'api/example.js', requirement: 'UC-01', requirement_source: 'docs/business-logic-v2/master-journey-truth-matrix.yaml',
  requirement_status: 'working baseline', policy: 'pending', actor: 'member',
  system_owner: 'Unresolved', data_owner: 'Unresolved', environment: 'preview',
  consumer: 'client', effects: 'writes state', disposition: 'REPAIR', rationale: 'needs evidence',
  evidence: ['api/example.js', 'docs/business-logic-v2/master-journey-truth-matrix.yaml'],
};
const sourcePath = entry.requirement_source;
const status = 'status: WORKING_BASELINE_NOT_LAUNCH_AUTHORIZATION\n';
const paths = ['api/example.js', 'api/other.js', 'public/index.html', sourcePath, 'backup/Dockerfile', 'public/site.css'];
const files = { [sourcePath]: `${status}- id: UC-01\n`, 'public/index.html': '<script>fetch("/api/example")</script>' };
const inspect = (entries = [], options = {}) => inspectRegister({
  paths, baselinePaths: paths.slice(0, -1), baselineTree: BASELINE_TREE,
  register: { baseline: BASELINE, baseline_tree: BASELINE_TREE, entries, exclusions: [] },
  read: path => files[path] ?? '', readBaseline: path => files[path] ?? '', ...options,
});

test('all tracked paths need entries or explicit exclusions, including new paths and previously missed types', () => {
  const result = inspect([entry]);
  assert.deepEqual(result.unmapped, ['api/other.js', 'backup/Dockerfile', sourcePath, 'public/index.html', 'public/site.css']);
  assert.deepEqual(result.newPaths, ['public/site.css']);
  assert.deepEqual(result.orphanCandidates, ['api/other.js']);
  assert.deepEqual(result.errors, []);
  assert.equal(isSurface('backup/Dockerfile'), true);
  assert.equal(isSurface('future/unknown.xyz'), true);
});

test('exclusions require tracked unique paths, rationale, and no overlapping entry', () => {
  const result = inspect([entry], { register: { baseline: BASELINE, baseline_tree: BASELINE_TREE, entries: [entry], exclusions: [
    { path: sourcePath, rationale: 'Reference document', classification: 'documentation' },
    { path: sourcePath, rationale: '', classification: 'documentation' },
    { path: 'api/example.js', rationale: 'overlap', classification: 'documentation' }, { path: 'missing', rationale: 'missing' },
  ] } });
  assert.ok(!result.unmapped.includes(sourcePath));
  assert.equal(result.errors.length, 5);
});

test('baseline commit and tree are pinned, and missing baseline never falls back to current paths', () => {
  const missing = inspect([entry], { baselinePaths: undefined, baselineTree: undefined });
  assert.equal(missing.baselineAvailable, false);
  assert.equal(missing.newPaths, null);
  assert.match(missing.errors.join('\n'), /baseline commit\/tree unavailable/);
  const forged = inspect([entry], { baselineTree: 'wrong', register: { baseline: 'wrong', baseline_tree: 'wrong', entries: [entry] } });
  assert.equal(forged.errors.length, 4);
  assert.equal(forged.removedPaths, null);
  const removed = inspect([entry], { baselinePaths: [...paths, 'deleted.txt'] });
  assert.deepEqual(removed.removedPaths, ['deleted.txt']);
});

test('requirement must be an exact declared identifier, not a prefix or prose mention', () => {
  for (const source of ['- id: UC-010', 'UC-01 is mentioned', '- id: UC-01-extra', 'id: UC-01_OTHER', 'id: UC-01 other', '# id: UC-01']) {
    const result = inspect([entry], { read: path => path === sourcePath ? status + source : files[path] ?? '' });
    assert.match(result.errors.join('\n'), /requirement identifier not found/, source);
  }
  for (const source of ['- id: UC-01\n', '{id: UC-01, other: true}', '{"id": "UC-01"}']) {
    const read = path => path === sourcePath ? status + source : files[path] ?? '';
    assert.deepEqual(inspect([entry], { read, readBaseline: read }).errors, []);
  }
});

test('completion claims cannot replace missing fields, requirements, or evidence', () => {
  const result = inspect([{ ...entry, requirement: 'UC-99', evidence: [], disposition: 'COMPLETE', rationale: '', complete: true }]);
  assert.equal(result.errors.length, 5);
});

test('duplicate and untracked entries fail', () => {
  const result = inspect([entry, entry, { ...entry, path: 'api/missing.js' }]);
  assert.equal(result.errors.length, 2);
});

test('route matching rejects prefixes and accepts exact route with query', () => {
  for (const text of ['/api/example-other', '/api/example2', '/api/example/sub', '/other/api/example']) {
    const result = inspect([entry], { read: path => path === 'public/index.html' ? `<script>fetch("${text}")</script>` : files[path] ?? '' });
    assert.ok(result.orphanCandidates.includes('api/example.js'), text);
  }
  const result = inspect([entry], { read: path => path === 'public/index.html' ? '<script>fetch("/api/example?x=1")</script>' : files[path] ?? '' });
  assert.ok(!result.orphanCandidates.includes('api/example.js'));
  assert.ok(result.lexicalReferences.includes('api/example.js'));
});

test('inert HTML and plainly dead functions cannot clear orphan reviews', () => {
  for (const content of [
    '<p>fetch("/api/example")</p>',
    '<script type="text/plain">fetch("/api/example")</script>',
    '<script src="/app.js">fetch("/api/example")</script>',
    '<script><!-- fetch("/api/example") //--></script>',
    '<!-- <script>fetch("/api/example")</script> -->',
    '<script>if(false){fetch("/api/example")}</script>',
    '<template><script>fetch("/api/example")</script></template>',
    '<template><template></template><script>fetch("/api/example")</script></template>',
    '<textarea><script>fetch("/api/example")</script></textarea>',
    '<style>/*<script>fetch("/api/example")</script>*/</style>',
    `<div data-example='<script>fetch("/api/example")</script>'></div>`,
    '<script type="text/plain; charset=utf-8">fetch("/api/example")</script>',
    '<script>if(false){if(true){fetch("/api/example")}}</script>', 
  ]) {
    const result = inspect([entry], { read: path => path === 'public/index.html' ? content : files[path] ?? '' });
    assert.ok(result.orphanCandidates.includes('api/example.js'), content);
  }
  for (const content of [
    '<template><script>fetch("/api/other")</script></template><script type="module">fetch("/api/example")</script>',
    '<script data-type="text/plain" data-x=">">fetch("/api/example")</script>',
  ]) {
    const result = inspect([entry], { read: path => path === 'public/index.html' ? content : files[path] ?? '' });
    assert.ok(result.lexicalReferences.includes('api/example.js'), content);
    assert.ok(result.unresolvedOrphans.includes('api/example.js'), content);
  }
  const orphan = { ...entry, path: 'api/other.js',
    orphan_review: { rationale: 'Consumer verified', evidence: ['workers/consumer.mjs'] } };
  const dead = inspect([orphan], {
    paths: [...paths, 'workers/consumer.mjs'],
    read: path => path === 'workers/consumer.mjs'
      ? 'function neverCalled(){fetch("/api/other")}'
      : files[path] ?? '',
  });
  assert.deepEqual(dead.unresolvedOrphans, ['api/example.js', 'api/other.js']);
});

test('orphan review closure requires independently approved immutable evidence', () => {
  const orphan = { ...entry, path: 'api/other.js',
    orphan_review: { rationale: 'Consumer verified', evidence: ['workers/consumer.mjs'] } };
  const approvalPath = 'workers/consumer-approval.json';
  const evidence = 'export async function refresh(){return fetch("/api/other")}';
  const approval = { type: 'feature-disposition-review-approval', version: 1,
    evidence_path: 'workers/consumer.mjs', evidence_sha256: createHash('sha256').update(evidence).digest('hex'),
    author: 'synthetic-author', reviewer: 'synthetic-reviewer',
    orphan_reviews: [{ handler_path: 'api/other.js', handler_sha256: createHash('sha256').update('').digest('hex'), route: '/api/other' }] };
  const fixtureFiles = { ...files, 'workers/consumer.mjs': evidence,
    [approvalPath]: JSON.stringify(approval) };
  const register = { baseline: BASELINE, baseline_tree: BASELINE_TREE, entries: [orphan],
    exclusions: [], evidence_approvals: { 'workers/consumer.mjs': approvalPath } };
  const baseOptions = { paths: [...paths, 'workers/consumer.mjs', approvalPath],
    baselinePaths: [...paths, 'workers/consumer.mjs', approvalPath],
    register, read: path => fixtureFiles[path] ?? '',
    readBaseline: path => fixtureFiles[path] ?? '',
  };
  assert.deepEqual(inspect([orphan], baseOptions).unresolvedOrphans, ['api/example.js', 'api/other.js']);
  assert.deepEqual(inspect([orphan], { ...baseOptions,
    verifyApproval: context => context.handlerPath === 'api/other.js'
      && context.consumerPath === 'workers/consumer.mjs'
      && context.route === '/api/other'
      && context.approval.evidence_path === 'workers/consumer.mjs'
  }).unresolvedOrphans, ['api/example.js']);
  assert.deepEqual(inspect([orphan], { ...baseOptions,
    verifyApproval: context => context.handlerPath === 'api/example.js'
  }).unresolvedOrphans, ['api/example.js', 'api/other.js']);
  assert.deepEqual(inspect([orphan], { ...baseOptions,
    read: path => path === 'api/other.js' ? 'changed handler' : fixtureFiles[path] ?? '',
    verifyApproval: () => true,
  }).unresolvedOrphans, ['api/example.js', 'api/other.js']);
  for (const bad of [
    { ...approval, orphan_reviews: undefined },
    { ...approval, orphan_reviews: [{ ...approval.orphan_reviews[0], route: '/api/example' }] },
    { ...approval, orphan_reviews: [{ ...approval.orphan_reviews[0], handler_sha256: 'wrong' }] },
  ]) {
    const changed = { ...fixtureFiles, [approvalPath]: JSON.stringify(bad) };
    assert.deepEqual(inspect([orphan], { ...baseOptions,
      read: path => changed[path] ?? '', readBaseline: path => changed[path] ?? '',
      verifyApproval: () => true,
    }).unresolvedOrphans, ['api/example.js', 'api/other.js']);
  }
  const commentedEvidence = '<!-- <script>fetch("/api/other")</script> -->';
  const commentedFiles = { ...fixtureFiles, 'workers/consumer.mjs': commentedEvidence };
  const commentedApproval = { ...approval,
    evidence_sha256: createHash('sha256').update(commentedEvidence).digest('hex') };
  commentedFiles[approvalPath] = JSON.stringify(commentedApproval);
  assert.deepEqual(inspect([orphan], { ...baseOptions,
    read: path => commentedFiles[path] ?? '',
    readBaseline: path => commentedFiles[path] ?? '',
    verifyApproval: () => true,
  }).unresolvedOrphans, ['api/example.js', 'api/other.js']);
});

test('orphan review needs independent tracked source referencing the exact route', () => {
  const orphan = { ...entry, path: 'api/other.js' };
  const review = evidence => ({ ...orphan, orphan_review: { rationale: 'Consumer verified', evidence } });
  for (const evidence of [[], ['missing'], ['api/other.js'], [sourcePath], ['public/index.html']]) {
    assert.deepEqual(inspect([review(evidence)]).unresolvedOrphans, ['api/example.js', 'api/other.js']);
  }
  const testOnly = inspect([review(['tests/consumer.test.mjs'])], {
    paths: [...paths, 'tests/consumer.test.mjs'],
    read: path => path === 'tests/consumer.test.mjs' ? 'fetch("/api/other")' : files[path] ?? '',
  });
  assert.deepEqual(testOnly.unresolvedOrphans, ['api/example.js', 'api/other.js']);
  const result = inspect([review(['workers/consumer.mjs'])], {
    paths: [...paths, 'workers/consumer.mjs'],
    read: path => path === 'workers/consumer.mjs' ? 'fetch("/api/other")' : files[path] ?? '',
  });
  assert.deepEqual(result.unresolvedOrphans, ['api/example.js', 'api/other.js']);
  for (const content of ['const claim = "/api/other";', '// fetch("/api/other")', '/*\nfetch("/api/other")\n*/', 'const claim = `fetch("/api/other")`']) {
    const attestation = inspect([review(['workers/consumer.mjs'])], {
      paths: [...paths, 'workers/consumer.mjs'],
      read: path => path === 'workers/consumer.mjs' ? content : files[path] ?? '',
    });
    assert.deepEqual(attestation.unresolvedOrphans, ['api/example.js', 'api/other.js'], content);
  }
  for (const content of ['// fetch("/api/example")', '/* fetch("/api/example") */', '<!-- fetch("/api/example") -->']) {
    const commented = inspect([entry], { read: path => path === 'public/index.html' ? content : files[path] ?? '' });
    assert.ok(commented.orphanCandidates.includes('api/example.js'), content);
  }
});

    // All baseline contents here are simulated; this fixture makes no production claim.
    function completeFixture() {
      const source = 'id: UC-01\n';
      const sourcePath = 'docs/requirements.yaml';
      const authorityPath = 'docs/authority.json';
      const integrationsPath = 'docs/integrations.json';
      const capabilitiesPath = 'docs/capabilities.json';
      const publicPath = 'public/client.js';
      const apiPath = 'api/example.js';
      const sha = createHash('sha256').update(source).digest('hex');
      const owner = { system_owner: 'team-a', data_owner: 'team-b' };
      const common = { ...entry, ...owner, requirement_source: sourcePath, requirement_status: 'ratified',
        authority_evidence: authorityPath };
      const capability = { ...common, id: 'CAP-1', evidence: [sourcePath] };
      delete capability.path;
      const allFiles = {
        [sourcePath]: source,
        [apiPath]: 'export default function handler() {}',
        [publicPath]: 'fetch("/api/example")',
        [authorityPath]: JSON.stringify({ type: 'feature-disposition-authority', version: 1,
          requirements: [{ id: 'UC-01', source: sourcePath, source_sha256: sha, status: 'ratified' }],
          ownership: [{ path: apiPath, ...owner }, { path: publicPath, ...owner }, { capability: 'CAP-1', ...owner }] }),
        [integrationsPath]: JSON.stringify({ type: 'feature-disposition-integration-inventory', version: 1,
          scope: 'Synthetic fixture', integrations: [{ name: 'synthetic', consumer: publicPath, endpoint: '/api/example' }] }),
        [capabilitiesPath]: JSON.stringify({ type: 'feature-disposition-capability-inventory', version: 1,
          scope: 'Synthetic fixture', capabilities: [{ id: 'CAP-1', description: 'Synthetic example capability' }] }),
      };
      const approvalPaths = Object.fromEntries([authorityPath, integrationsPath, capabilitiesPath]
        .map(path => [path, path.replace('.json', '-approval.json')]));
      approvalPaths[publicPath] = 'evidence/public-client-approval.json';
      for (const [path, approvalPath] of Object.entries(approvalPaths)) {
        allFiles[approvalPath] = JSON.stringify({ type: 'feature-disposition-review-approval', version: 1,
          evidence_path: path, evidence_sha256: createHash('sha256').update(allFiles[path]).digest('hex'),
          author: 'synthetic-author', reviewer: 'synthetic-reviewer',
          ...(path === publicPath ? { orphan_reviews: [{ handler_path: apiPath,
            handler_sha256: createHash('sha256').update(allFiles[apiPath]).digest('hex'), route: '/api/example' }] } : {}) });
      }
      const fixturePaths = Object.keys(allFiles);
      const register = { baseline: BASELINE, baseline_tree: BASELINE_TREE, integration_inventory: integrationsPath,
        capability_inventory: capabilitiesPath, capabilities: [capability], evidence_approvals: approvalPaths,
        entries: [apiPath, publicPath].map(path => ({
          ...common, path, evidence: [path, sourcePath],
          ...(path === apiPath ? { orphan_review: { rationale: 'Synthetic approved consumer',
            evidence: [publicPath] } } : {}),
        })),
        exclusions: [sourcePath, authorityPath, integrationsPath, capabilitiesPath, ...Object.values(approvalPaths)]
          .map(path => ({ path, rationale: 'reference document', classification: 'documentation' })) };
      return { paths: fixturePaths, baselinePaths: [...fixturePaths], baselineTree: BASELINE_TREE, register,
        read: path => allFiles[path], readBaseline: path => allFiles[path], allFiles,
        verifyApproval: ({ approval }) => approval.author === 'synthetic-author' && approval.reviewer === 'synthetic-reviewer' };
    }

    function refreshFixtureApproval(fixture, evidencePath) {
      const approvalPath = fixture.register.evidence_approvals[evidencePath];
      const approval = JSON.parse(fixture.allFiles[approvalPath]);
      approval.evidence_sha256 = createHash('sha256').update(fixture.allFiles[evidencePath]).digest('hex');
      fixture.allFiles[approvalPath] = JSON.stringify(approval);
    }

    function runFixture(fixture, args = ['--check']) {
      const git = args => {
        if (args[0] === 'ls-files') return fixture.paths.join('\0') + '\0';
        if (args[0] === 'ls-tree') return (args.at(-1) === BASELINE ? fixture.baselinePaths : fixture.evidencePaths ?? fixture.paths).join('\0') + '\0';
        if (args[0] === 'cat-file') return 'commit\n';
        if (args[0] === 'rev-parse') return `${args[1] === 'HEAD' ? 'b'.repeat(40) : BASELINE_TREE}\n`;
        if (args[0] === 'merge-base') {
          if (fixture.unrelatedEvidence) throw new Error('not an ancestor');
          return '';
        }
        if (args[0] === 'show') return fixture.readBaseline(args[1].slice(BASELINE.length + 1));
        throw new Error('unexpected git command');
      };
      let report;
      const status = main(args, git, path => path === 'docs/wfc-cons-003/feature-disposition-register.json'
        ? JSON.stringify(fixture.register) : fixture.read(path), text => { report = JSON.parse(text); }, fixture.verifyApproval);
      return { status, report };
    }

    test('strict CLI logic accepts a complete synthetic baseline and reports independent states', () => {
      const { status, report } = runFixture(completeFixture());
      assert.equal(status, 0);
      assert.deepEqual(Object.values(report.completeness), [true, true, true, true, true, true]);
      assert.equal(report.total, 10);
      assert.equal(report.mapped, 2);
      assert.equal(report.excludedCount, 8);
      assert.equal(report.unmappedCount, 0);
      assert.equal(report.capabilities, 1);
      assert.equal(report.unresolvedNonfile, 0);
      assert.match(report.integrationCoverage, /cannot be independently established/);
    });

    test('strict CLI fails closed on current register, unresolved records, absent independent inventories and drift', () => {
      const cli = spawnSync(process.execPath, ['scripts/check-feature-dispositions.mjs', '--check'], { encoding: 'utf8' });
      assert.equal(cli.status, 1);
      const current = JSON.parse(cli.stdout);
      assert.equal(current.completeness.requirements, false);
      assert.ok(current.unresolved.surfaceRequirements > 0);
      for (const mutate of [
        f => { delete f.register.integration_inventory; },
        f => { delete f.register.capability_inventory; },
        f => { f.register.capabilities[0].system_owner = 'Unresolved'; },
        f => { f.register.capabilities[0].requirement = 'Unmapped'; f.register.capabilities[0].requirement_status = 'Unresolved'; },
        f => { f.register.entries[0].system_owner = 'Unresolved'; },
        f => { f.register.entries.pop(); },
        f => { const original = f.readBaseline; f.readBaseline = path => path === f.register.integration_inventory ? '{}' : original(path); },
        f => { f.register.capability_inventory = f.register.integration_inventory; },
        f => { f.register.entries[0].authority_evidence = f.register.entries[0].requirement_source; },
      ]) {
        const fixture = completeFixture();
        mutate(fixture);
        assert.equal(runFixture(fixture).status, 1);
      }
      const unresolved = completeFixture();
      unresolved.register.capabilities[0].system_owner = 'Unresolved';
      const report = runFixture(unresolved).report;
      assert.equal(report.unresolvedNonfile, 1);
      assert.equal(report.unresolved.capabilityOwners, 1);
      assert.equal(report.unresolved.surfaceOwners, 0);
      assert.equal(runFixture(unresolved, []).status, 0);
    });

    test('ratified, proposed and historical claims require matching immutable evidence and source digest', () => {
      for (const status of ['ratified', 'proposed', 'historical']) {
        const fixture = completeFixture();
        const authority = JSON.parse(fixture.allFiles['docs/authority.json']);
        authority.requirements[0].status = status;
        fixture.allFiles['docs/authority.json'] = JSON.stringify(authority);
        refreshFixtureApproval(fixture, 'docs/authority.json');
        for (const record of [...fixture.register.entries, ...fixture.register.capabilities]) record.requirement_status = status;
        assert.equal(runFixture(fixture).status, 0, status);
        fixture.allFiles['docs/requirements.yaml'] += '# modified\n';
        assert.equal(runFixture(fixture).status, 1, status);
      }
    });

    test('integration inventory requires an exact operational consumer call', () => {
      const fixture = completeFixture();
      const doc = JSON.parse(fixture.allFiles['docs/integrations.json']);
      doc.integrations[0].endpoint = '/api/fabricated';
      fixture.allFiles['docs/integrations.json'] = JSON.stringify(doc);
      assert.equal(runFixture(fixture).status, 1);
      fixture.allFiles['public/client.js'] = '// fetch("/api/fabricated")';
      assert.equal(runFixture(fixture).status, 1);
    });

    test('separately pinned prior ancestor can supply later evidence without changing the inventory baseline', () => {
      const fixture = completeFixture();
      fixture.register.evidence_commit = 'a'.repeat(40);
      fixture.baselinePaths = fixture.baselinePaths.filter(path => !Object.hasOwn(fixture.register.evidence_approvals, path)
        && !Object.values(fixture.register.evidence_approvals).includes(path));
      assert.equal(runFixture(fixture).status, 0);
      fixture.unrelatedEvidence = true;
      assert.equal(runFixture(fixture).status, 1);
      fixture.unrelatedEvidence = false;
      fixture.register.evidence_commit = 'b'.repeat(40);
      assert.equal(runFixture(fixture).status, 1);
      fixture.register.evidence_commit = 'not-a-commit';
      assert.equal(runFixture(fixture).status, 1);
    });

    test('ancestor evidence and self-approval cannot replace an independent trusted verifier', () => {
      const fixture = completeFixture();
      fixture.register.evidence_commit = 'a'.repeat(40);
      fixture.verifyApproval = undefined;
      assert.equal(runFixture(fixture).status, 1);
      fixture.verifyApproval = () => true;
      const approvalPath = fixture.register.evidence_approvals['docs/authority.json'];
      const approval = JSON.parse(fixture.allFiles[approvalPath]);
      approval.reviewer = approval.author;
      fixture.allFiles[approvalPath] = JSON.stringify(approval);
      assert.equal(runFixture(fixture).status, 1);
      approval.reviewer = 'synthetic-reviewer';
      approval.evidence_sha256 = '0'.repeat(64);
      fixture.allFiles[approvalPath] = JSON.stringify(approval);
      assert.equal(runFixture(fixture).status, 1);
      refreshFixtureApproval(fixture, 'docs/authority.json');
      fixture.verifyApproval = () => false;
      assert.equal(runFixture(fixture).status, 1);
      fixture.verifyApproval = () => { throw new Error('untrusted'); };
      assert.equal(runFixture(fixture).status, 1);
    });

    test('test-only public and orphan-review sources cannot establish operational consumption', () => {
      for (const path of ['public/test/consumer.js', 'public/consumer.test.js', 'tests/consumer.mjs', 'workers/consumer.spec.mjs']) {
        const orphan = { ...entry, path: 'api/other.js', orphan_review: { rationale: 'claim', evidence: [path] } };
        const result = inspect([orphan], { paths: [...paths, path],
          read: file => file === path ? 'fetch("/api/other")' : files[file] ?? '' });
        assert.ok(result.unresolvedOrphans.includes('api/other.js'), path);
      }
      const result = inspect([entry], { read: path => path === 'public/index.html' ? 'const x = "/api/example"' : files[path] ?? '' });
      assert.ok(result.orphanCandidates.includes('api/example.js'));
    });
test('unsupported status and ownership assertions cannot be self-attested', () => {
    const falseClaims = inspect([{ ...entry, requirement_status: 'RATIFIED', system_owner: 'CEO', data_owner: 'CEO' }]);
    assert.match(falseClaims.errors.join('\n'), /requirement_status/);
    assert.match(falseClaims.errors.join('\n'), /system_owner/);
    assert.match(falseClaims.errors.join('\n'), /data_owner/);
    const noStatusEvidence = inspect([entry], { read: path => path === sourcePath ? '- id: UC-01' : files[path] ?? '' });
    assert.match(noStatusEvidence.errors.join('\n'), /requirement_status/);
    const missingEvidence = inspect([{ ...entry, evidence: ['api/example.js'] }]);
    assert.match(missingEvidence.errors.join('\n'), /evidence must include/);
});

test('executable surfaces cannot be excluded and integrations remain explicitly unassessed', () => {
    const result = inspect([], { register: { baseline: BASELINE, baseline_tree: BASELINE_TREE, entries: [], exclusions: [
      { path: 'api/example.js', rationale: 'not needed', classification: 'documentation' }, { path: 'backup/Dockerfile', rationale: 'not needed', classification: 'historical' },
    ] } });
    assert.equal(result.errors.filter(error => error.includes('not eligible for exclusion')).length, 2);
    assert.match(result.integrationCoverage, /not assessed/);
});

test('exclusions require classifications and reject executable documents', () => {
  for (const [path, content, classification] of [
    ['docs/example.md', '#!/bin/sh\necho x', 'documentation'],
    ['docs/example.md', '<script>run()</script>', 'historical'],
    ['docs/deploy.yaml', 'apiVersion: v1\nkind: Pod', 'documentation'],
    ['docs/package.json', '{"scripts":{"build":"node x"}}', 'documentation'],
    ['docs/example.js', 'run()', 'documentation'],
    ['docs/example.md', '# document', undefined],
    ['docs/example.md', '# document', 'non-executable-asset'],
  ]) {
    const result = inspect([], { paths: [path], read: () => content,
      register: { baseline: BASELINE, baseline_tree: BASELINE_TREE, entries: [],
        exclusions: [{ path, classification, rationale: 'reference' }] } });
    assert.match(result.errors.join('\n'), /not eligible/, path);
  }
});

test('explicit unmapped file and capability requirements remain separately unresolved', () => {
  const fixture = completeFixture();
  fixture.register.entries[0].requirement = 'Unmapped';
  fixture.register.entries[0].requirement_status = 'Unresolved';
  fixture.register.capabilities[0].requirement = 'Unmapped';
  fixture.register.capabilities[0].requirement_status = 'Unresolved';
  const { status, report } = runFixture(fixture);
  assert.equal(status, 1);
  assert.equal(report.unresolved.surfaceRequirements, 1);
  assert.equal(report.unresolved.capabilityRequirements, 1);
  assert.equal(report.unresolvedNonfile, 1);
  assert.deepEqual(report.errors, []);
});

test('working-baseline status requires the exact requirement and marker in the pinned source', () => {
  const updated = { ...entry, requirement: 'UC-02' };
  const result = inspect([updated], { read: path => path === sourcePath ? `${status}- id: UC-01\n- id: UC-02\n` : files[path] ?? '' });
  assert.match(result.errors.join('\n'), /requirement_status/);
  const missingMarker = inspect([entry], { readBaseline: path => path === sourcePath ? '- id: UC-01\n' : '' });
  assert.match(missingMarker.errors.join('\n'), /requirement_status/);
});

test('working-baseline status rejects edited, duplicated or ambiguous requirement rows', () => {
  const baseline = `${status}- {id: UC-01, objective: original}\n- {id: UC-02, objective: other}\n`;
  const edited = `${status}- {id: UC-01, objective: changed}\n- {id: UC-02, objective: other}\n`;
  const run = current => inspect([entry], {
    read: path => path === sourcePath ? current : files[path] ?? '',
    readBaseline: path => path === sourcePath ? baseline : files[path] ?? '',
  });
  assert.deepEqual(run(baseline).errors, []);
  assert.match(run(edited).errors.join('\n'), /requirement_status/);
  assert.match(run(`${baseline}- {id: UC-01, objective: forged}\n`).errors.join('\n'), /requirement_status/);
  const block = `${status}- id: UC-01\n  objective: original\n- id: UC-02\n`;
  const blockResult = inspect([entry], {
    read: path => path === sourcePath ? block.replace('original', 'changed') : files[path] ?? '',
    readBaseline: path => path === sourcePath ? block : files[path] ?? '',
  });
  assert.match(blockResult.errors.join('\n'), /requirement_status/);
  const spaced = block.replace('  objective:', '\n  objective:');
  const spacedResult = inspect([entry], {
    read: path => path === sourcePath ? spaced.replace('original', 'changed') : files[path] ?? '',
    readBaseline: path => path === sourcePath ? spaced : files[path] ?? '',
  });
  assert.match(spacedResult.errors.join('\n'), /requirement_status/);
});
