import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectRegister, isSurface } from '../../scripts/check-feature-dispositions.mjs';

const entry = {
  path: 'api/example.js', requirement: 'UC-01', requirement_source: 'docs/requirements.yaml',
  requirement_status: 'working baseline', policy: 'pending', actor: 'member',
  system_owner: 'Unresolved', data_owner: 'Unresolved', environment: 'preview',
  consumer: 'client', effects: 'writes state', disposition: 'REPAIR', rationale: 'needs evidence',
  evidence: ['api/example.js'],
};
const paths = ['api/example.js', 'api/other.js', 'public/index.html', 'docs/requirements.yaml'];
const files = { 'docs/requirements.yaml': 'UC-01', 'public/index.html': '/api/example' };
const inspect = entries => inspectRegister({ paths, register: { entries }, read: path => files[path] });

test('reports unmapped surfaces and public-reference candidates independently', () => {
  const result = inspect([entry]);
  assert.deepEqual(result.unmapped, ['api/other.js', 'public/index.html']);
  assert.deepEqual(result.orphanCandidates, ['api/other.js']);
  assert.deepEqual(result.errors, []);
});

test('completion claims cannot replace missing fields, requirements, or evidence', () => {
  const result = inspect([{ ...entry, requirement: 'UC-99', evidence: [], disposition: 'COMPLETE', rationale: '', complete: true }]);
  assert.equal(result.errors.length, 4);
});

test('duplicate and untracked entries fail', () => {
  const result = inspect([entry, entry, { ...entry, path: 'api/missing.js' }]);
  assert.equal(result.errors.length, 2);
});

test('orphan candidates need a documented review with tracked evidence', () => {
  const orphan = { ...entry, path: 'api/other.js' };
  assert.deepEqual(inspect([orphan]).unresolvedOrphans, ['api/other.js']);
  assert.deepEqual(inspect([{ ...orphan, orphan_review: { rationale: 'Consumer verified', evidence: ['missing'] } }]).unresolvedOrphans, ['api/other.js']);
  const reviewed = inspect([{ ...orphan, orphan_review: { rationale: 'Consumer verified', evidence: ['api/other.js'] } }]);
  assert.deepEqual(reviewed.orphanCandidates, ['api/other.js']);
  assert.deepEqual(reviewed.unresolvedOrphans, []);
});

test('includes workflows, tests, SQL and worker entrypoints', () => {
  for (const path of ['.github/workflows/test.yml', 'tests/a.test.mjs', 'packages/durability/sql/001.sql', 'worker-app/Dockerfile', 'workers/survey/src/index.html', 'config/jobs.json', 'package.json']) {
    assert.equal(isSurface(path), true, path);
  }
  assert.equal(isSurface('docs/example.md'), false);
});
