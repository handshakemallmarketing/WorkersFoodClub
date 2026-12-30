import assert from 'node:assert/strict';
import test from 'node:test';
import { BASELINE, BASELINE_TREE, inspectRegister, isSurface } from '../../scripts/check-feature-dispositions.mjs';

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
const files = { [sourcePath]: `${status}- id: UC-01\n`, 'public/index.html': 'fetch("/api/example")' };
const inspect = (entries = [], options = {}) => inspectRegister({
  paths, baselinePaths: paths.slice(0, -1), baselineTree: BASELINE_TREE,
  register: { baseline: BASELINE, baseline_tree: BASELINE_TREE, entries, exclusions: [] },
  read: path => files[path] ?? '', ...options,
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
    { path: sourcePath, rationale: 'Reference document' },
    { path: sourcePath, rationale: '' },
    { path: 'api/example.js', rationale: 'overlap' }, { path: 'missing', rationale: 'missing' },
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
  assert.equal(forged.errors.length, 3);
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
    assert.deepEqual(inspect([entry], { read: path => path === sourcePath ? status + source : files[path] ?? '' }).errors, []);
  }
});

test('completion claims cannot replace missing fields, requirements, or evidence', () => {
  const result = inspect([{ ...entry, requirement: 'UC-99', evidence: [], disposition: 'COMPLETE', rationale: '', complete: true }]);
  assert.equal(result.errors.length, 4);
});

test('duplicate and untracked entries fail', () => {
  const result = inspect([entry, entry, { ...entry, path: 'api/missing.js' }]);
  assert.equal(result.errors.length, 2);
});

test('route matching rejects prefixes and accepts exact route with query', () => {
  for (const text of ['/api/example-other', '/api/example2', '/api/example/sub', '/other/api/example']) {
    const result = inspect([entry], { read: path => path === 'public/index.html' ? `fetch("${text}")` : files[path] ?? '' });
    assert.ok(result.orphanCandidates.includes('api/example.js'), text);
  }
  const result = inspect([entry], { read: path => path === 'public/index.html' ? 'fetch("/api/example?x=1")' : files[path] ?? '' });
  assert.ok(!result.orphanCandidates.includes('api/example.js'));
});

test('orphan review needs independent tracked source referencing the exact route', () => {
  const orphan = { ...entry, path: 'api/other.js' };
  const review = evidence => ({ ...orphan, orphan_review: { rationale: 'Consumer verified', evidence } });
  for (const evidence of [[], ['missing'], ['api/other.js'], [sourcePath], ['public/index.html']]) {
    assert.deepEqual(inspect([review(evidence)]).unresolvedOrphans, ['api/other.js']);
  }
  const result = inspect([review(['tests/consumer.test.mjs'])], {
    paths: [...paths, 'tests/consumer.test.mjs'],
    read: path => path === 'tests/consumer.test.mjs' ? 'fetch("/api/other")' : files[path] ?? '',
  });
  assert.deepEqual(result.unresolvedOrphans, []);
  for (const content of ['const claim = "/api/other";', '// fetch("/api/other")', '/*\nfetch("/api/other")\n*/', 'const claim = `fetch("/api/other")`']) {
    const attestation = inspect([review(['tests/consumer.test.mjs'])], {
      paths: [...paths, 'tests/consumer.test.mjs'],
      read: path => path === 'tests/consumer.test.mjs' ? content : files[path] ?? '',
    });
    assert.deepEqual(attestation.unresolvedOrphans, ['api/other.js'], content);
  }
  for (const content of ['// fetch("/api/example")', '/* fetch("/api/example") */', '<!-- fetch("/api/example") -->']) {
    const commented = inspect([entry], { read: path => path === 'public/index.html' ? content : files[path] ?? '' });
    assert.ok(commented.orphanCandidates.includes('api/example.js'), content);
  }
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
      { path: 'api/example.js', rationale: 'not needed' }, { path: 'backup/Dockerfile', rationale: 'not needed' },
    ] } });
    assert.equal(result.errors.filter(error => error.includes('not eligible for exclusion')).length, 2);
    assert.match(result.integrationCoverage, /not assessed/);
});
