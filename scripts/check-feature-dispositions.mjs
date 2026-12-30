import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const BASELINE = '21c081f9b1cdb31cd7add57001259f44207e74c9';
export const BASELINE_TREE = 'a55c80da0ffb4d8b6c8052b582df8dd0b4e46d85';
const registerPath = 'docs/wfc-cons-003/feature-disposition-register.json';
const dispositions = new Set(['KEEP', 'REPAIR', 'CONSOLIDATE', 'CONTAIN', 'ARCHIVE', 'RETIRE-CANDIDATE', 'MISSING']);
const fields = ['requirement', 'requirement_source', 'requirement_status', 'policy', 'actor', 'system_owner', 'data_owner', 'environment', 'consumer', 'effects', 'disposition', 'rationale'];
const consumerPattern = /\.(?:js|mjs|cjs|ts|tsx|jsx)$/;
const workingBaselineSource = 'docs/business-logic-v2/master-journey-truth-matrix.yaml';

function isExcludable(path) {
  return /^(?:docs|evidence)\/.*\.(?:md|json|jsonl|ya?ml|txt)$/i.test(path)
    || /(?:^|\/)README(?:\.md|\.txt)?$/i.test(path);
}

// Every tracked path needs either a disposition or an explicit exclusion.
export function isSurface(path) {
  return typeof path === 'string' && path.length > 0;
}

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function hasRequirement(source, requirement) {
  if (typeof source !== 'string' || typeof requirement !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(requirement)) return false;
  const id = escapeRegExp(requirement);
  return source.split(/\r?\n/).some(line => !/^\s*#/.test(line)
    && new RegExp(`^\\s*(?:-\\s*)?(?:\\{\\s*)?(?:["']id["']|id)\\s*:\\s*(?:["']${id}["']|${id})(?=\\s*(?:[,}#]|$))`).test(line.replace(/\s+#.*$/, '')));
}

// A deliberately conservative lexer: dynamic strings and ambiguous slash expressions
// are ignored rather than treated as evidence. Comments never count as references.
function tokens(source) {
  if (typeof source !== 'string') return [];
  const out = [];
  let i = 0;
  while (i < source.length) {
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      i = end < 0 ? source.length : end + 3;
    } else if (source.startsWith('/*', i)) {
      const end = source.indexOf('*/', i + 2);
      i = end < 0 ? source.length : end + 2;
    } else if (source[i] === '/') {
      const end = source.indexOf('\n', i + 1);
      i = end < 0 ? source.length : end + 1;
    } else if (source[i] === '"' || source[i] === "'" || source[i] === '`') {
      const quote = source[i++];
      let value = '', valid = true, closed = false;
      while (i < source.length) {
        const ch = source[i++];
        if (ch === quote) { closed = true; break; }
        if (ch === '\\') { valid = false; i++; continue; }
        if (quote === '`' && ch === '$' && source[i] === '{') valid = false;
        value += ch;
      }
      if (closed) out.push({ type: 'string', value: valid ? value : null });
    } else if (/[A-Za-z_$]/.test(source[i])) {
      const start = i++;
      while (i < source.length && /[A-Za-z0-9_$]/.test(source[i])) i++;
      out.push({ type: 'word', value: source.slice(start, i) });
    } else if (/\s/.test(source[i])) {
      i++;
    } else {
      out.push({ type: 'punct', value: source[i++] });
    }
  }
  return out;
}

function routeLiteral(value, path) {
  if (typeof value !== 'string') return false;
  const route = `/api/${path.slice(4, -3)}`;
  return value === route || value.startsWith(`${route}?`) || value.startsWith(`${route}#`);
}

function hasRoute(source, path) {
  return tokens(source).some(token => token.type === 'string' && routeLiteral(token.value, path));
}

function hasConsumerCall(source, path) {
  const parts = tokens(source);
  return parts.some((token, i) => {
    const simple = token.type === 'word' && token.value === 'fetch' && parts[i - 1]?.value !== '.';
    const method = token.type === 'word' && (token.value === 'axios' || token.value === 'navigator')
      && parts[i + 1]?.value === '.' && (token.value === 'axios'
        ? ['get', 'post', 'put', 'patch', 'delete'].includes(parts[i + 2]?.value)
        : parts[i + 2]?.value === 'sendBeacon');
    const open = i + (method ? 3 : 1);
    return (simple || method) && parts[open]?.value === '(' && parts[open + 1]?.type === 'string'
      && routeLiteral(parts[open + 1].value, path)
      && [')', ','].includes(parts[open + 2]?.value);
  });
}

export function inspectRegister({ paths, baselinePaths, baselineTree, register, read }) {
  const tracked = new Set(paths);
  const entries = new Map();
  const exclusions = new Map();
  const errors = [];
  if (!register || !Array.isArray(register.entries)) throw new Error('Register entries must be an array');
  if (register.baseline !== BASELINE) errors.push(`baseline must be ${BASELINE}`);
  if (register.baseline_tree !== BASELINE_TREE) errors.push(`baseline_tree must be ${BASELINE_TREE}`);
  if (!Array.isArray(baselinePaths) || baselineTree !== BASELINE_TREE) {
    errors.push(`Pinned baseline commit/tree unavailable or mismatched; fetch it with: git fetch --no-tags origin ${BASELINE}`);
  }
  if (register.exclusions !== undefined && !Array.isArray(register.exclusions)) errors.push('Register exclusions must be an array');
  const contents = new Map();
  function readTracked(path) {
    if (!tracked.has(path)) return undefined;
    if (!contents.has(path)) {
      try { contents.set(path, read(path)); }
      catch { contents.set(path, undefined); errors.push(`Cannot read tracked file: ${path}`); }
    }
    return contents.get(path);
  }
  for (const entry of register.entries) {
    if (!entry || typeof entry.path !== 'string' || !tracked.has(entry.path)) {
      errors.push(`Invalid surface: ${entry?.path ?? '(missing)'}`);
      continue;
    }
    if (entries.has(entry.path)) errors.push(`Duplicate surface: ${entry.path}`);
    entries.set(entry.path, entry);
    for (const field of fields) {
      if (!nonempty(entry[field])) errors.push(`${entry.path}: missing ${field}`);
    }
    if (!dispositions.has(entry.disposition)) errors.push(`${entry.path}: invalid disposition`);
    if (!tracked.has(entry.requirement_source) || !hasRequirement(readTracked(entry.requirement_source), entry.requirement)) {
      errors.push(`${entry.path}: requirement identifier not found in tracked source`);
    }
    if (!Array.isArray(entry.evidence) || entry.evidence.length === 0 || entry.evidence.some(path => typeof path !== 'string' || !tracked.has(path))) {
      errors.push(`${entry.path}: evidence must name tracked files`);
    } else if (!entry.evidence.includes(entry.path) || !entry.evidence.includes(entry.requirement_source)) {
      errors.push(`${entry.path}: evidence must include the surface and requirement source`);
    }
    if (entry.requirement_status !== 'Unresolved' && !(entry.requirement_status === 'working baseline'
        && entry.requirement_source === workingBaselineSource
        && /^status:\s*WORKING_BASELINE_NOT_LAUNCH_AUTHORIZATION\s*$/m.test(readTracked(workingBaselineSource) ?? ''))) {
      errors.push(`${entry.path}: unsupported or unsubstantiated requirement_status`);
    }
    for (const owner of ['system_owner', 'data_owner']) {
      if (entry[owner] !== 'Unresolved') errors.push(`${entry.path}: ${owner} must remain Unresolved without verified authority`);
    }
  }
  for (const exclusion of Array.isArray(register.exclusions) ? register.exclusions : []) {
    if (!exclusion || typeof exclusion.path !== 'string' || !tracked.has(exclusion.path)) {
      errors.push(`Invalid exclusion: ${exclusion?.path ?? '(missing)'}`);
      continue;
    }
    if (!nonempty(exclusion.rationale)) errors.push(`${exclusion.path}: exclusion missing rationale`);
    if (!isExcludable(exclusion.path)) errors.push(`${exclusion.path}: path is not eligible for exclusion`);
    if (exclusions.has(exclusion.path)) errors.push(`Duplicate exclusion: ${exclusion.path}`);
    if (entries.has(exclusion.path)) errors.push(`Surface also excluded: ${exclusion.path}`);
    exclusions.set(exclusion.path, exclusion);
  }
  const unmapped = paths.filter(path => !entries.has(path) && !exclusions.has(path)).sort();
  const publicSources = paths.filter(path => /^public\/.*\.(?:html|js|mjs)$/.test(path)).map(readTracked);
  const orphanCandidates = paths.filter(path => /^api\/[^/]+\.js$/.test(path))
    .filter(path => !publicSources.some(source => hasRoute(source, path))).sort();
  const unresolvedOrphans = orphanCandidates.filter(path => {
    const review = entries.get(path)?.orphan_review;
    return !review || !nonempty(review.rationale) || !Array.isArray(review.evidence)
      || !review.evidence.length || review.evidence.some(file => typeof file !== 'string' || !tracked.has(file))
      || !review.evidence.some(file => file !== path && file !== registerPath && consumerPattern.test(file)
        && hasConsumerCall(readTracked(file), path));
  });
  const baseline = Array.isArray(baselinePaths) && baselineTree === BASELINE_TREE ? new Set(baselinePaths) : null;
  return {
    baseline: BASELINE, baselineTree: BASELINE_TREE, baselineAvailable: baseline !== null,
    newPaths: baseline ? paths.filter(path => !baseline.has(path)).sort() : null,
    removedPaths: baseline ? baselinePaths.filter(path => !tracked.has(path)).sort() : null,
    integrationCoverage: 'not assessed; tracked-file inventory cannot establish external integration completeness',
    assertionCoverage: 'descriptive fields and referenced consumer calls are not independently certified',
    surfaces: paths.length, mapped: entries.size, excluded: [...exclusions.keys()].sort(), unmapped,
    orphanCandidates, unresolvedOrphans, errors,
  };
}

function main() {
  const git = args => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const paths = git(['ls-files', '-z']).split('\0').filter(Boolean);
  let baselinePaths, baselineTree;
  try {
    if (git(['cat-file', '-t', BASELINE]).trim() !== 'commit') throw new Error('not a commit');
    baselineTree = git(['rev-parse', `${BASELINE}^{tree}`]).trim();
    if (baselineTree === BASELINE_TREE) baselinePaths = git(['ls-tree', '-r', '-z', '--name-only', BASELINE]).split('\0').filter(Boolean);
  } catch {
    // Shallow clones must fetch the pinned commit; never substitute HEAD.
  }
  const read = path => readFileSync(path, 'utf8');
  const register = JSON.parse(read(registerPath));
  const result = inspectRegister({ paths, baselinePaths, baselineTree, register, read });
  console.log(JSON.stringify(result, null, 2));
  // External integrations cannot be exhaustively derived from tracked paths.
  if (result.errors.length || process.argv.includes('--check')) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
