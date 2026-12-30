import test from 'node:test';
import assert from 'node:assert/strict';
import { discover } from '../../scripts/discover-source-surfaces.mjs';

const files = {
  'config/routes.json': JSON.stringify({ rewrites: [{ source: '/apply', destination: '/join.html' }], redirects: [{ source: '/signup', destination: '/join' }] }),
  'config/jobs.json': JSON.stringify({ jobs: [{ path: '/api/job' }] }),
  'api/job.js': '',
  'packages/durability/sql/001.sql': '-- CREATE TABLE ignored (x int);\nCREATE TABLE IF NOT EXISTS member (id int);',
  'lib/member-auth-challenge-delivery.js': 'function sampleAdapter() {}',
  'worker-app/worker.mjs': "if (p === '/account') {}",
  '.github/workflows/example.yml': 'name: Example\non:\n  pull_request:\n    branches: [main]\n  workflow_dispatch:\njobs:\n',
  '.github/workflows/inline.yml': 'on: [push, pull_request]\njobs:\n',
};
const register = { entries: [{ path: 'api/job.js' }], capabilities: [
  { id: 'apply', evidence: ['config/routes.json'], policy: 'serves /apply', consumer: '', effects: '', rationale: '' },
  { id: 'prefix', evidence: ['config/routes.json'], policy: 'serves /apply-more', consumer: '', effects: '', rationale: '' },
  { id: 'wrong-source', evidence: ['other'], policy: 'serves /apply', consumer: '', effects: '', rationale: '' },
] };
const run = (overrides = {}) => discover({ paths: Object.keys(files), read: p => files[p], register, ...overrides });

test('discovers independent declarations and keeps matches distinct from file coverage', () => {
  const report = run();
  assert.deepEqual(report.candidates.find(c => c.id === 'rewrite:/apply').candidateCapabilities, ['apply']);
  assert.equal(report.candidates.find(c => c.id === 'handler:/api/job').fileDisposition, true);
  assert.deepEqual(report.candidates.find(c => c.id === 'handler:/api/job').candidateCapabilities, []);
  assert.equal(report.counts['table-declaration'].discovered, 1);
  assert.equal(report.counts['integration-adapter'].discovered, 1);
  assert.equal(report.counts['route-literal'].discovered, 1);
  assert.equal(report.counts['workflow-trigger'].discovered, 4);
  assert.deepEqual(report.capabilityIdsWithoutCandidate, ['prefix', 'wrong-source']);
});

test('duplicate declarations are reported, not silently merged', () => {
  const read = p => p === 'config/jobs.json' ? JSON.stringify({ jobs: [{ path: '/api/job' }, { path: '/api/job' }] }) : files[p];
  assert.deepEqual(run({ read }).duplicateDiscoveryIds, ['job:/api/job']);
});

test('missing survey admin boundaries fail rather than silently omit admin routes', () => {
  assert.throws(() => run({ paths: [...Object.keys(files), 'workers/survey/src/worker.js'], read: p => p === 'workers/survey/src/worker.js' ? 'changed' : files[p] }), /SURVEY_ADMIN_BOUNDARY_NOT_FOUND/);
});
