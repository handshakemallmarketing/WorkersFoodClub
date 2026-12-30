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

// Tokenize the restricted literal declarations without executing the source.
function mountTokens(text) {
  const tokens = [];
  const re = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\[\s\S]|[^`\\])*`)|(?:\/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\n])+\/[a-z]*)|(?:[A-Za-z_$][\w$]*|.)/g;
  for (const match of text.matchAll(re)) {
    const value = match[0];
    if (/^\s|^\/[/*]/.test(value)) continue;
    tokens.push({ value, offset: match.index });
  }
  return tokens;
}

function mountDeclarations(text, name, prefix, suffix) {
  const tokens = mountTokens(text);
  const matches = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!prefix.every((v, j) => tokens[i + j]?.value === v)) continue;
    let j = i + prefix.length;
    while (j < tokens.length && tokens[j].value !== ']') {
      const token = tokens[j++];
      if (token.value === ',') continue;
      if (name === 'EXACT' && !/^(['"])\/[^\\'"]*\1$/.test(token.value)) throw new Error(`UNSUPPORTED_MOUNT_DECLARATION:${name}`);
      if (name === 'PATTERNS' && !/^\/.+\/[a-z]*$/.test(token.value)) throw new Error(`UNSUPPORTED_MOUNT_DECLARATION:${name}`);
      matches.push({ value: name === 'EXACT' ? token.value.slice(1, -1) : token.value,
        line: text.slice(0, token.offset).split('\n').length });
    }
    if (!suffix.every((v, k) => tokens[j + k]?.value === v)) throw new Error(`UNSUPPORTED_MOUNT_DECLARATION:${name}`);
    return matches;
  }
  throw new Error(`MOUNT_DECLARATION_NOT_FOUND:${name}`);
}

function sqlCode(text) {
  return text.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|\$([A-Za-z_][A-Za-z0-9_]*|)\$[\s\S]*?\$\1\$/g,
    s => s.replace(/[^\n]/g, ' '));
}

// These are lexical candidates, not independently verified capability mappings.
export function discover({ paths, read, register }) {
  const candidates = [];
  const unsupportedWorkflowSyntax = [];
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
  const mountFile = 'worker-app/mount.mjs';
  if (paths.includes(mountFile)) {
    const text = read(mountFile);
    for (const [name, prefix, suffix] of [
      ['EXACT', ['const', 'EXACT', '=', 'new', 'Set', '(', '['], [']', ')']],
      ['PATTERNS', ['const', 'PATTERNS', '=', '['], [']']],
    ]) {
      for (const declaration of mountDeclarations(text, name, prefix, suffix)) {
        add(name === 'EXACT' ? 'mount-exact' : 'mount-pattern', `${mountFile}#${declaration.value}`,
          mountFile, declaration.value, { line: declaration.line, declaration: declaration.value,
            context: 'Conditional main-server mount claim; not standalone Worker dispatch or proof of enabled ingress.' });
      }
    }
  }
  for (const file of paths.filter(p => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p)).sort()) {
    const text = read(file);
    const block = /^(?:on|'on'|"on"):[ \t]*([^\n]*)(?:\n|$)((?:[ \t]+[^\n]*(?:\n|$)|[ \t]*\n)*)/m.exec(text);
    if (!block) continue;
    const inline = block[1].replace(/\s+#.*$/, '').trim();
    let events = [];
    if (/^[a-z_][a-z0-9_]*$/.test(inline)) events = [inline];
    else if (/^\[\s*(?:['"]?[a-z_][a-z0-9_]*['"]?\s*(?:,\s*['"]?[a-z_][a-z0-9_]*['"]?\s*)*)?\]$/.test(inline))
      events = [...inline.matchAll(/[a-z_][a-z0-9_]*/g)].map(m => m[0]);
    else if (!inline || inline.startsWith('#')) {
      const lines = block[2].split('\n').filter(line => line.trim() && !line.trim().startsWith('#'));
      const indent = Math.min(...lines.map(line => line.match(/^[ \t]*/)[0].length));
      for (const line of lines.filter(line => line.match(/^[ \t]*/)[0].length === indent)) {
        const event = /^\s*(?:([a-z_][a-z0-9_]*)|'([a-z_][a-z0-9_]*)'|"([a-z_][a-z0-9_]*)")\s*:/.exec(line);
        if (event) events.push(event[1] || event[2] || event[3]);
        else unsupportedWorkflowSyntax.push({ source: file, syntax: line.trim() });
      }
      if (!lines.length) unsupportedWorkflowSyntax.push({ source: file, syntax: 'empty on declaration' });
    } else unsupportedWorkflowSyntax.push({ source: file, syntax: inline });
    for (const event of events) add('workflow-trigger', `${file}#${event}`, file, event);
  }
  for (const file of paths.filter(p => /^packages\/durability\/sql\/[^/]+\.sql$/.test(p) ||
    /^(?:worker-app\/schema\.sql|worker-app\/source\/cloudflare\/(?:d1-schema|schema\.repo)\.sql|workers\/survey\/schema\/[^/]+\.sql)$/.test(p)).sort()) {
    const schemaClass = file.startsWith('packages/') ? 'postgresql-migration' :
      file.startsWith('worker-app/source/') ? 'archived-d1-snapshot' :
      file.startsWith('worker-app/') ? 'mounted-postgresql-schema' : 'recovered-survey-schema';
    const dialect = schemaClass === 'postgresql-migration' || schemaClass === 'mounted-postgresql-schema' ? 'postgresql' : 'sqlite-d1';
    if (schemaClass === 'postgresql-migration') add('migration', path.basename(file), file, path.basename(file),
      { fileDisposition: register.entries.some(e => e.path === file) });
    const sql = sqlCode(read(file));
    for (const match of sql.matchAll(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_][a-z0-9_]*(?:\s*\.\s*[a-z_][a-z0-9_]*)?)/gi)) {
      const table = match[1].replace(/\s/g, '').toLowerCase();
      add('table-declaration', `${file}#${table}`, file, table, { schemaClass, dialect,
        namespace: table.includes('.') ? table.split('.')[0] : schemaClass === 'mounted-postgresql-schema' ? 'club' : 'unspecified',
        line: sql.slice(0, match.index).split('\n').length });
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
  const repeated = (kind, normalize = key => key) => {
    const groups = new Map();
    for (const c of candidates.filter(c => c.kind === kind)) {
      const key = normalize(c.id.slice(c.id.lastIndexOf('#') + 1));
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
    limitations: ['Dynamic routes, undeclared patterns, triggers, external integrations, database state, hosted configuration and owner-only surfaces are not exhaustively discoverable here.',
      'SQL extraction recognizes unquoted identifiers only and does not resolve search paths generally; declarations and adapter names may be false positives; file-level registration is not a capability mapping.',
      'An unmatched candidate is not proof of a missing feature, and a match is not proof of deployment or ownership.'],
    counts,
    duplicateDiscoveryIds: [...ids].filter(([, n]) => n > 1).map(([id]) => id).sort(),
    unsupportedWorkflowSyntax,
    repeatedTableNames: repeated('table-declaration', key => key.split('.').at(-1)),
    sharedRouteLiterals: repeated('route-literal'),
    mountRouteComparisons: candidates.filter(c => c.kind === 'mount-exact').map(mount => ({
      mount: mount.id,
      comparisons: candidates.filter(c => c.kind === 'route-literal' &&
        c.id.slice(c.id.lastIndexOf('#') + 1) === mount.declaration).map(c => c.id).sort(),
    })),
    capabilityIdsWithoutCandidate: register.capabilities.map(c => c.id).filter(id => !referenced.has(id)).sort(),
    candidates: candidates.sort((a, b) => a.id.localeCompare(b.id)),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const paths = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const read = file => readFileSync(path.join(root, file), 'utf8');
  console.log(JSON.stringify(discover({ paths, read, register: JSON.parse(read(registerFile)) }), null, 2));
}
