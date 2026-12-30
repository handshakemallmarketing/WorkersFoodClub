import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const dispositions = new Set(['KEEP', 'REPAIR', 'CONSOLIDATE', 'CONTAIN', 'ARCHIVE', 'RETIRE-CANDIDATE', 'MISSING']);
const fields = ['requirement', 'requirement_source', 'requirement_status', 'policy', 'actor', 'system_owner', 'data_owner', 'environment', 'consumer', 'effects', 'disposition', 'rationale'];
const sourcePattern = /\.(?:js|mjs|cjs|ts|tsx|jsx|html|sql|sh)$/;

export function isSurface(path) {
  return /^(?:api|backup|config|lib|ops|packages|public|scripts|server|tests|worker-app|workers)\//.test(path) && sourcePattern.test(path)
    || /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)
    || /^(?:config\/.*\.json|(?:packages\/[^/]+\/|worker-app\/)?package\.json|workers\/[^/]+\/wrangler\.jsonc)$/.test(path)
    || path === 'worker-app/Dockerfile'
    || path === 'neon.ts';
}

export function inspectRegister({ paths, register, read }) {
  const tracked = new Set(paths);
  const surfaces = paths.filter(isSurface).sort();
  const entries = new Map();
  const errors = [];
  if (!register || !Array.isArray(register.entries)) throw new Error('Register entries must be an array');
  for (const entry of register.entries) {
    if (!entry || typeof entry.path !== 'string' || !tracked.has(entry.path) || !isSurface(entry.path)) {
      errors.push(`Invalid surface: ${entry?.path ?? '(missing)'}`);
      continue;
    }
    if (entries.has(entry.path)) errors.push(`Duplicate surface: ${entry.path}`);
    entries.set(entry.path, entry);
    for (const field of fields) {
      if (typeof entry[field] !== 'string' || !entry[field].trim()) errors.push(`${entry.path}: missing ${field}`);
    }
    if (!dispositions.has(entry.disposition)) errors.push(`${entry.path}: invalid disposition`);
    if (!tracked.has(entry.requirement_source) || typeof entry.requirement !== 'string'
        || !read(entry.requirement_source).includes(entry.requirement)) {
      errors.push(`${entry.path}: requirement not found in tracked source`);
    }
    if (!Array.isArray(entry.evidence) || entry.evidence.length === 0 || entry.evidence.some(path => !tracked.has(path))) {
      errors.push(`${entry.path}: evidence must name tracked files`);
    }
  }
  const unmapped = surfaces.filter(path => !entries.has(path));
  const publicSources = paths.filter(path => /^public\/.*\.(?:html|js|mjs)$/.test(path)).map(read);
  const orphanCandidates = surfaces.filter(path => /^api\/[^/]+\.js$/.test(path))
    .filter(path => !publicSources.some(source => source.includes(`/api/${path.slice(4, -3)}`)));
  const unresolvedOrphans = orphanCandidates.filter(path => {
    const review = entries.get(path)?.orphan_review;
    return !review || typeof review.rationale !== 'string' || !review.rationale.trim()
      || !Array.isArray(review.evidence) || !review.evidence.length || review.evidence.some(file => !tracked.has(file));
  });
  return { surfaces: surfaces.length, mapped: surfaces.length - unmapped.length, unmapped, orphanCandidates, unresolvedOrphans, errors };
}

function main() {
  const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const read = path => readFileSync(path, 'utf8');
  const register = JSON.parse(read('docs/wfc-cons-003/feature-disposition-register.json'));
  const result = inspectRegister({ paths, register, read });
  console.log(JSON.stringify(result, null, 2));
  if (result.errors.length || (process.argv.includes('--check') && (result.unmapped.length || result.unresolvedOrphans.length))) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
