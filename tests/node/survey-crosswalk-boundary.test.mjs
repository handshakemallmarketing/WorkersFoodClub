// WFC-CONS-006 E2 (#223): containment of the crosswalk modules. Static checks only: no database, no network, no live data.
// The synthetic label on a plan is a CALLER ASSERTION. These tests show what the repository does to keep the modules from being
// wired to anything at runtime; they cannot show that a caller's rows are synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const MODULES = ['lib/survey-crosswalk.js', 'lib/survey-crosswalk-db.js'];
const SELF = new Set([...MODULES, 'tests/node/survey-crosswalk.test.mjs', 'tests/node/survey-crosswalk-durable.test.mjs', 'tests/node/survey-crosswalk-boundary.test.mjs']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.next', 'coverage']);
const TEXT = /\.(js|mjs|cjs|ts|tsx|json|ya?ml|sh|toml|html|md)$/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name), st = statSync(full);
    if (st.isDirectory()) yield* walk(full); else if (TEXT.test(name)) yield full;
  }
}

test('nothing in the repository imports, runs or schedules the crosswalk modules except their own tests', () => {
  const offenders = [];
  for (const file of walk(ROOT)) {
    const rel = relative(ROOT, file);
    if (SELF.has(rel) || rel.startsWith('docs/')) continue;
    if (/survey-crosswalk/.test(readFileSync(file, 'utf8'))) offenders.push(rel);
  }
  assert.deepEqual(offenders, []);
});

test('the modules import only node:crypto and each other plus the E1 adapter, and use no environment, network, file or process API', () => {
  const allowed = { 'lib/survey-crosswalk.js': [], 'lib/survey-crosswalk-db.js': ['node:crypto', './survey-crosswalk.js', './prospect-identity-db.js'] };
  for (const m of MODULES) {
    const src = readFileSync(join(ROOT, m), 'utf8');
    const imports = [...src.matchAll(/^import\s.*?from\s+'([^']+)'/gm)].map((x) => x[1]).sort();
    assert.deepEqual(imports, [...allowed[m]].sort(), m);
    assert.doesNotMatch(src, /process\.env|process\.argv|\bfetch\s*\(|XMLHttpRequest|\bimport\s*\(|require\s*\(|child_process|node:(net|http|https|fs|dns|tls|dgram)|new\s+WebSocket/, m);
  }
});

test('no route, registry entry, job, script or workflow exists for the crosswalk', () => {
  const registry = JSON.parse(readFileSync(join(ROOT, 'config/api-capabilities.json'), 'utf8'));
  assert.equal(/survey[-_]?crosswalk|survey-import|import-survey/.test(JSON.stringify(registry)), false);   // the older D1 migration review routes are a different feature
  assert.equal(existsSync(join(ROOT, 'api/survey-crosswalk.js')), false);
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(/survey[-_]?crosswalk/.test(JSON.stringify(pkg.scripts ?? {})), false);
  assert.equal(/survey[-_]?crosswalk/.test(readFileSync(join(ROOT, 'config/jobs.json'), 'utf8')), false);
});

test('each module states the caller-trust assumption in its header, and neither claims that a source change is required to reach real data', () => {
  for (const m of MODULES) {
    const head = readFileSync(join(ROOT, m), 'utf8').slice(0, 2600);
    assert.match(head, /CALLER TRUST/, m);
    assert.doesNotMatch(head, /cannot be pointed at real|until the owner authorizes that separately/, m);
  }
});
