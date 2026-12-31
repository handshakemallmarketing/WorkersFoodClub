import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('inventories mount declarations independently of worker comparisons', () => {
  const file = 'worker-app/mount.mjs';
  const source = readFileSync(new URL('../../worker-app/mount.mjs', import.meta.url), 'utf8');
  const fixture = text => run({ paths: [...Object.keys(files), file], read: p => p === file ? text : files[p] });
  const report = fixture(source);
  assert.equal(report.counts['mount-exact'].discovered, 51);
  assert.equal(report.counts['mount-pattern'].discovered, 3);
  const expected = `/account /account/logins /announcements /events /events.ics /forgot /login /prices /privacy /reset /unsubscribe /verify /confirm-email
    /admin/announcements /admin/audit /admin/events /admin/items /admin/items.csv /admin/members /admin/sessions
    /api/account/delete /api/account/email /api/account/notify /api/account/password /api/account/update /api/announcements/delete /api/announcements/save
    /api/events/delete /api/events/save /api/forgot /api/items/delete /api/items/image /api/items/import /api/items/save /api/items/vote /api/login /api/logout
    /api/me /api/members/disable /api/members/role /api/resend-verification /api/reset /api/sessions/revoke /api/signup /api/club-session /api/club-session-check /api/club-session-end /api/club-employee-session /api/club-employee-logout /admin/crosswalk /api/crosswalk/confirm`.trim().split(/\s+/).sort();
  assert.deepEqual(report.candidates.filter(c => c.kind === 'mount-exact').map(c => c.declaration).sort(), expected);
  assert.deepEqual(report.candidates.filter(c => c.kind === 'mount-pattern').map(c => c.declaration).sort(),
    [String.raw`/^\/events\/\d+\.ics$/`, String.raw`/^\/img\/\d+$/`, String.raw`/^\/admin\/members\/\d+\/logins$/`].sort());
  assert.ok(report.candidates.some(c => c.id === `mount-exact:${file}#/account` && c.line === 12));
  const modified = source.replace("'/account',", "'/added',").replace('const EXACT', '// const EXACT = new Set([\"/fake\"]);\nconst example = "const EXACT = new Set([\'/fake\'])";\nconst EXACT');
  const changed = fixture(modified);
  assert.ok(changed.candidates.some(c => c.id === `mount-exact:${file}#/added`));
  assert.ok(!changed.candidates.some(c => c.id === `mount-exact:${file}#/account` || c.id === `mount-exact:${file}#/fake`));
  const changedPattern = fixture(source.replace(String.raw`/^\/img\/\d+$/`, String.raw`/^\/new\/\d+$/`));
  assert.ok(changedPattern.candidates.some(c => c.declaration === String.raw`/^\/new\/\d+$/`));
  assert.ok(!changedPattern.candidates.some(c => c.declaration === String.raw`/^\/img\/\d+$/`));
});

test('inventories both tracked operational-source schemas and archived snapshots', () => {
  const schemaPaths = ['worker-app/schema.sql', 'workers/survey/schema/0001_baseline.sql',
    'worker-app/source/cloudflare/d1-schema.sql', 'worker-app/source/cloudflare/schema.repo.sql'];
  const report = run({ paths: [...Object.keys(files), ...schemaPaths], read: p => files[p] ?? readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8') });
  assert.deepEqual(schemaPaths.map(p => report.candidates.filter(c => c.kind === 'table-declaration' && c.source === p).length), [13, 15, 9, 9]);
});

test('distinguishes SQL source and namespace, ignoring commented and quoted declarations', () => {
  const schemas = {
    'worker-app/schema.sql': "-- CREATE TABLE fake (id int);\nCREATE TABLE member (id int);\nSELECT 'CREATE TABLE ghost (id int)';",
    'workers/survey/schema/0001_baseline.sql': '/* CREATE TABLE fake (id int); */ CREATE TABLE member (id int); CREATE TABLE other.member (id int);',
    'worker-app/source/cloudflare/d1-schema.sql': 'CREATE TABLE member (id int);',
  };
  const report = run({ paths: [...Object.keys(files), ...Object.keys(schemas)], read: p => schemas[p] ?? files[p] });
  assert.equal(report.counts['table-declaration'].discovered, 5);
  assert.ok(report.candidates.some(c => c.id === 'table-declaration:workers/survey/schema/0001_baseline.sql#other.member'));
  assert.equal(report.repeatedTableNames.find(c => c.key === 'member').ids.length, 5);
  assert.ok(report.candidates.some(c => c.id === 'table-declaration:worker-app/source/cloudflare/d1-schema.sql#member' && c.schemaClass === 'archived-d1-snapshot'));
  assert.ok(!report.candidates.some(c => /#(?:fake|ghost)$/.test(c.id)));
});

test('handles workflow trigger forms and reports unsupported syntax', () => {
  const workflows = {
    '.github/workflows/scalar.yml': 'on: push\njobs:\n',
    '.github/workflows/quoted.yml': '"on": [push, pull_request] # comment\njobs:\n',
    '.github/workflows/invalid.yml': 'on: *events\njobs:\n',
    '.github/workflows/comment.yml': '# on: push\nname: "on: push"\njobs:\n',
  };
  const report = run({ paths: [...Object.keys(files), ...Object.keys(workflows)], read: p => workflows[p] ?? files[p] });
  assert.ok(report.candidates.some(c => c.id === 'workflow-trigger:.github/workflows/scalar.yml#push'));
  assert.ok(report.candidates.some(c => c.id === 'workflow-trigger:.github/workflows/quoted.yml#pull_request'));
  assert.ok(report.unsupportedWorkflowSyntax.some(c => c.source === '.github/workflows/invalid.yml'));
  assert.ok(!report.candidates.some(c => c.source === '.github/workflows/comment.yml'));
});
