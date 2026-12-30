import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const registerFile = 'docs/wfc-cons-003/feature-disposition-register.json';

function mentions(text, value) {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z0-9_/-])${escaped}(?=$|[^A-Za-z0-9_/-])`).test(text);
}

// These are lexical candidates, not independently verified capability mappings.
export function discover({ paths, read, register }) {
  const candidates = [];
  const add = (kind, key, source, needle = key, extra = {}) => {
    const matches = register.capabilities.filter(c =>
      c.evidence?.includes(source) &&
      mentions([c.id, c.policy, c.consumer, c.effects, c.rationale].join(' '), needle)
    ).map(c => c.id).sort();
    candidates.push({ id: `${kind}:${key}`, kind, source, ...extra, candidateCapabilities: matches });
  };
  const routeSource = 'config/routes.json';
  const routes = JSON.parse(read(routeSource));
  for (const kind of ['rewrites', 'redirects']) {
    for (const rule of routes[kind]) {
      add(kind.slice(0, -1), rule.source, routeSource, rule.source, { destination: rule.destination });
    }
  }
  for (const file of paths.filter(p => /^api\/[^/]+\.js$/.test(p)).sort()) {
    const route = `/api/${path.basename(file, '.js')}`;
    add('handler', route, file, route, { fileDisposition: register.entries.some(e => e.path === file) });
  }
  const jobsSource = 'config/jobs.json';
  for (const job of JSON.parse(read(jobsSource)).jobs) add('job', job.path, jobsSource, job.path);
  for (const [file, variable, prefix] of [
    ['worker-app/worker.mjs', 'p', ''],
    ['worker-app/mount.mjs', 'pathname', ''],
    ['workers/survey/src/worker.js', 'url.pathname', ''],
    ['workers/survey/src/worker.js', 'p', '/api/admin'],
  ]) {
    if (!paths.includes(file)) continue;
    const text = read(file);
    const start = text.indexOf('async function handleAdmin');
    const end = text.indexOf('__name(handleAdmin', start);
    if (prefix && (start < 0 || end < 0)) throw new Error(`SURVEY_ADMIN_BOUNDARY_NOT_FOUND:${file}`);
    const source = prefix ? text.slice(start, end) : text;
    const pattern = new RegExp(`\\b${variable.replace('.', '\\.')}\\s*(?:===|!==)\\s*["'](/[^"'\\s]*)["']`, 'g');
    for (const route of new Set([...source.matchAll(pattern)].map(m => prefix + m[1]))) {
      add('route-literal', `${file}#${route}`, file, route);
    }
  }
  for (const file of paths.filter(p => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p)).sort()) {
    const text = read(file);
    const block = /^on:[ \t]*(\[[^\n]*\]|[^\n]*)\n((?:[ \t]+[^\n]*\n|[ \t]*\n)*)/m.exec(text);
    if (!block) continue;
    const events = block[1].startsWith('[')
      ? [...block[1].matchAll(/[a-z_]+/g)].map(m => m[0])
      : [...block[2].matchAll(/^  ([a-z_]+):/gm)].map(m => m[1]);
    for (const event of events) add('workflow-trigger', `${file}#${event}`, file, event);
  }
  for (const file of paths.filter(p => /^packages\/durability\/sql\/[^/]+\.sql$/.test(p)).sort()) {
    add('migration', path.basename(file), file, path.basename(file),
      { fileDisposition: register.entries.some(e => e.path === file) });
    const sql = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');
    for (const match of sql.matchAll(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_][a-z0-9_]*)/gi)) {
      add('table-declaration', `${file}#${match[1].toLowerCase()}`, file, match[1]);
    }
  }
  const adapters = 'lib/member-auth-challenge-delivery.js';
  for (const match of read(adapters).matchAll(/\bfunction\s+([A-Za-z][A-Za-z0-9]*Adapter)\s*\(/g)) {
    add('integration-adapter', match[1], adapters, match[1]);
  }
  for (const file of paths.filter(p => /^(?:config\/[^/]+\.json|ops\/jobs\/[^/]+\.json|workers\/survey\/wrangler\.jsonc)$/.test(p)).sort()) {
    add('configuration-file', file, file, file, { fileDisposition: register.entries.some(e => e.path === file) });
  }
  const ids = new Map();
  for (const candidate of candidates) ids.set(candidate.id, (ids.get(candidate.id) || 0) + 1);
  const referenced = new Set(candidates.flatMap(c => c.candidateCapabilities));
  const repeated = kind => {
    const groups = new Map();
    for (const c of candidates.filter(c => c.kind === kind)) {
      const key = c.id.slice(c.id.lastIndexOf('#') + 1);
      groups.set(key, [...(groups.get(key) || []), c.id]);
    }
    return [...groups].filter(([, values]) => values.length > 1)
      .sort(([a], [b]) => a.localeCompare(b)).map(([key, ids]) => ({ key, ids }));
  };
  const counts = {};
  for (const c of candidates) {
    counts[c.kind] ??= { discovered: 0, withCandidateMatch: 0, withoutCandidateMatch: 0 };
    counts[c.kind].discovered++;
    counts[c.kind][c.candidateCapabilities.length ? 'withCandidateMatch' : 'withoutCandidateMatch']++;
  }
  return {
    scope: 'Lexical source discovery only; candidate matches require independent semantic review.',
    limitations: ['Dynamic routes, patterns, triggers, external integrations, database state, hosted configuration and owner-only surfaces are not exhaustively discoverable here.',
      'SQL declarations and adapter names may be false positives; file-level registration is not a capability mapping.',
      'An unmatched candidate is not proof of a missing feature, and a match is not proof of deployment or ownership.'],
    counts,
    duplicateDiscoveryIds: [...ids].filter(([, n]) => n > 1).map(([id]) => id).sort(),
    repeatedTableNames: repeated('table-declaration'),
    sharedRouteLiterals: repeated('route-literal'),
    capabilityIdsWithoutCandidate: register.capabilities.map(c => c.id).filter(id => !referenced.has(id)).sort(),
    candidates: candidates.sort((a, b) => a.id.localeCompare(b.id)),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const paths = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const read = file => readFileSync(path.join(root, file), 'utf8');
  console.log(JSON.stringify(discover({ paths, read, register: JSON.parse(read(registerFile)) }), null, 2));
}
