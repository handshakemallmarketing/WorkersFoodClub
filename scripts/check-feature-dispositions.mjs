import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const BASELINE = '21c081f9b1cdb31cd7add57001259f44207e74c9';
export const BASELINE_TREE = 'a55c80da0ffb4d8b6c8052b582df8dd0b4e46d85';
const registerPath = 'docs/wfc-cons-003/feature-disposition-register.json';
const dispositions = new Set(['KEEP', 'REPAIR', 'CONSOLIDATE', 'CONTAIN', 'ARCHIVE', 'RETIRE-CANDIDATE', 'MISSING']);
const fields = ['requirement', 'requirement_source', 'requirement_status', 'policy', 'actor', 'system_owner', 'data_owner', 'environment', 'consumer', 'effects', 'disposition', 'rationale'];
const consumerPattern = /\.(?:js|mjs|cjs|ts|tsx|jsx)$/;
const workingBaselineSource = 'docs/business-logic-v2/master-journey-truth-matrix.yaml';

// Optional register schema: authority_evidence on an entry points to a
// JSON file {type:"feature-disposition-authority",version:1,requirements:[],
// ownership:[]}. Requirement records bind id, source, source_sha256 and status;
// ownership records bind path, system_owner and data_owner. integration_inventory
// points to a JSON file {type:"feature-disposition-integration-inventory",
// version:1,scope,integrations:[{name,consumer,endpoint}]} (or an empty list
// with absence_basis). capability_inventory points to a different JSON
// file {type:"feature-disposition-capability-inventory",version:1,scope,
// capabilities:[{id,description}]} (or an empty list with absence_basis).
// Its IDs must exactly match the register. Capabilities use entry fields except
// path, plus id; requirement may be "Unmapped". Ownership evidence binds
// capability instead of path. Requirements on either record may be "Unmapped"
// only with status "Unresolved". These attestations cannot prove real-world
// authority, operational reachability, or exhaustive external/non-file discovery.
// Evidence of these types is not currently established by the register; do not
// fabricate it. register.evidence_commit may name an earlier ancestor commit;
// otherwise the pinned baseline is used. Evidence must be tracked and unchanged
// since that commit. register.evidence_approvals maps each evidence path to a
// separate tracked JSON approval path, with {type:"feature-disposition-review-approval",
// version:1,evidence_path,evidence_sha256,author,reviewer}. The digest binds exact
// evidence bytes and author and reviewer must differ. For orphan-review closure,
// the approval additionally contains orphan_reviews: [{handler_path,
// handler_sha256, route}], binding an exact handler at the evidence commit to
// the approved consumer source. An unrelated approval cannot close the review. An injected trusted verifier
// must authenticate the approval, reviewer identity, authority and independence
// from the true author, using an independently configured trust root. The CLI has
// no such verifier or trust root and therefore cannot accept these attestations.
// Commit ancestry, distinct names and structured records alone establish none of
// those properties. Even authenticated approval cannot prove completeness or truth.
// Exclusions require a
// classification: documentation, historical, or non-executable-asset. Filename
// and content checks are conservative heuristics, not execution-safety proofs.

function isExcludable(path, classification, source) {
  const document = /^(?:docs|evidence)\/.*\.(?:md|json|jsonl|ya?ml|txt)$/i.test(path)
    || /(?:^|\/)README(?:\.md|\.txt)?$/i.test(path);
  if (classification === 'non-executable-asset') return /\.(?:png|jpe?g|gif|webp|ico|woff2?|ttf|otf|pdf)$/i.test(path);
  if (!['documentation', 'historical'].includes(classification) || !document || typeof source !== 'string') return false;
  return !/(?:^|\/)(?:package|tsconfig|vercel|netlify|docker-compose)\.(?:json|ya?ml)$/i.test(path)
    && !/^\s*#!/.test(source)
    && !/<script\b/i.test(source)
    && !/^\s*(?:apiVersion|kind|runs|run|command|entrypoint)\s*:/im.test(source);
}

// Every tracked path needs either a disposition or an explicit exclusion.
export function isSurface(path) {
  return typeof path === 'string' && path.length > 0;
}

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const operational = path => consumerPattern.test(path)
  && !/(?:^|\/)(?:tests?|__tests__|fixtures?|mocks?)(?:\/|$)/i.test(path)
  && !/(?:^|[.\-_])(?:test|spec|mock|fixture)(?:[.\-_]|$)/i.test(path);

function hasRequirement(source, requirement) {
  if (typeof source !== 'string' || typeof requirement !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(requirement)) return false;
  const id = escapeRegExp(requirement);
  return source.split(/\r?\n/).some(line => !/^\s*#/.test(line)
    && new RegExp(`^\\s*(?:-\\s*)?(?:\\{\\s*)?(?:["']id["']|id)\\s*:\\s*(?:["']${id}["']|${id})(?=\\s*(?:[,}#]|$))`).test(line.replace(/\s+#.*$/, '')));
}

function requirementRow(source, requirement) {
  if (typeof source !== 'string' || typeof requirement !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(requirement)) return null;
  const id = escapeRegExp(requirement);
  const pattern = new RegExp(`^([ \\t]*)(?:-[ \\t]*)?(?:\\{[ \\t]*)?(?:["']id["']|id)[ \\t]*:[ \\t]*(?:["']${id}["']|${id})(?=[ \\t]*(?:[,}#]|$))`);
  const lines = source.split(/\r?\n/);
  const matches = [];
  for (let i = 0; i < lines.length; i++) {
    const match = pattern.exec(lines[i]);
    if (!match) continue;
    const line = lines[i];
    if (/^[ \t]*(?:-[ \t]*)?\{/.test(line)) {
      if (!/}\s*$/.test(line)) return null;
      matches.push(line);
      continue;
    }
    const row = [line];
    for (let j = i + 1; j < lines.length; j++) {
      if (!lines[j].trim() || /^\s*#/.test(lines[j])) {
        row.push(lines[j]);
        continue;
      }
      const indentation = /^[ \t]*/.exec(lines[j])[0].length;
      if (indentation <= match[1].length) break;
      row.push(lines[j]);
    }
    matches.push(row.join('\n'));
  }
  return matches.length === 1 ? matches[0] : null;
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
      const startOfString = i;
      const quote = source[i++];
      let value = '', valid = true, closed = false;
      while (i < source.length) {
        const ch = source[i++];
        if (ch === quote) { closed = true; break; }
        if (ch === '\\') { valid = false; i++; continue; }
        if (quote === '`' && ch === '$' && source[i] === '{') valid = false;
        value += ch;
      }
      if (closed) out.push({ type: 'string', value: valid ? value : null, offset: startOfString, end: i });
    } else if (/[A-Za-z_$]/.test(source[i])) {
      const start = i++;
      while (i < source.length && /[A-Za-z0-9_$]/.test(source[i])) i++;
      out.push({ type: 'word', value: source.slice(start, i), offset: start, end: i });
    } else if (/\s/.test(source[i])) {
      i++;
    } else {
      out.push({ type: 'punct', value: source[i], offset: i, end: i + 1 });
      i++;
    }
  }
  return out;
}

function routeLiteral(value, path) {
  if (typeof value !== 'string') return false;
  const route = `/api/${path.slice(4, -3)}`;
  return value === route || value.startsWith(`${route}?`) || value.startsWith(`${route}#`);
}

function hasConsumerCall(source, path, exact = false) {
  const parts = tokens(source);
  return parts.some((token, i) => {
    const simple = token.type === 'word' && token.value === 'fetch' && parts[i - 1]?.value !== '.';
    const method = token.type === 'word' && (token.value === 'axios' || token.value === 'navigator')
      && parts[i + 1]?.value === '.' && (token.value === 'axios'
        ? ['get', 'post', 'put', 'patch', 'delete'].includes(parts[i + 2]?.value)
        : parts[i + 2]?.value === 'sendBeacon');
    const open = i + (method ? 3 : 1);
    return (simple || method) && parts[open]?.value === '(' && parts[open + 1]?.type === 'string'
      && (exact ? parts[open + 1].value === path : routeLiteral(parts[open + 1].value, path))
      && [')', ','].includes(parts[open + 2]?.value);
  });
}

// A bounded lexical HTML scanner, not a DOM or proof of execution. Consume whole
// tags (including quoted attributes) and raw-text elements before looking for
// inline scripts; template contents are inert until explicitly instantiated.
function executableScriptSources(path, source) {
  if (typeof source !== 'string') return [];
  if (!/\.html$/i.test(path)) return [source];
  const scripts = [];
  const tagPattern = /<!--[\s\S]*?(?:-->|$)|<\/?([a-z][\w:-]*)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
  const rawText = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript']);
  let templateDepth = 0, match;
  while ((match = tagPattern.exec(source))) {
    if (!match[1]) continue; // comment
    const name = match[1].toLowerCase();
    const closing = match[0].startsWith('</');
    if (name === 'template') {
      templateDepth = Math.max(0, templateDepth + (closing ? -1 : 1));
      continue;
    }
    if (closing) continue;
    if (name === 'plaintext') break;
    if (!rawText.has(name)) continue;
    const closePattern = new RegExp('</' + name + '\\s*>', 'gi');
    closePattern.lastIndex = tagPattern.lastIndex;
    const close = closePattern.exec(source);
    if (!close) break; // ambiguous/unclosed raw text: no further candidates
    const body = source.slice(tagPattern.lastIndex, close.index);
    tagPattern.lastIndex = closePattern.lastIndex;
    if (name !== 'script' || templateDepth) continue;
    const attributes = new Map();
    const attrPattern = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;
    for (const attr of match[2].matchAll(attrPattern)) {
      const key = attr[1].toLowerCase();
      if (!attributes.has(key)) attributes.set(key, attr[2] ?? attr[3] ?? attr[4] ?? '');
    }
    // A src attribute, even blank, means inline body is not the external script.
    if (attributes.has('src') || attributes.has('nomodule')) continue;
    const type = (attributes.get('type') ?? '').trim().toLowerCase();
    if (type && !/^(?:text\/javascript|application\/javascript|application\/ecmascript|module|text\/ecmascript)$/.test(type)) continue;
    if (/<!--|-->/u.test(body)) continue;
    scripts.push(body);
  }
  return scripts;
}

function withoutPlainDeadCode(source) {
  const ranges = [];
  const parts = tokens(source);
  for (let i = 0; i < parts.length - 4; i++) {
    if (parts[i].type !== 'word' || !['if', 'while'].includes(parts[i].value)
        || parts[i + 1].value !== '(' || !['false', '0'].includes(parts[i + 2].value)
        || parts[i + 2].type === 'string' || parts[i + 3].value !== ')' || parts[i + 4].value !== '{') continue;
    let depth = 0;
    for (let j = i + 4; j < parts.length; j++) {
      if (parts[j].type !== 'punct') continue;
      if (parts[j].value === '{') depth++;
      if (parts[j].value === '}' && --depth === 0) {
        // Keep else/control syntax and replace only the body.
        ranges.push([parts[i + 4].offset, parts[j].end]);
        break;
      }
    }
  }
  const declarationPattern = /(?:^|[^\w$])(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/g;
  let match;
  while ((match = declarationPattern.exec(source))) {
    if (/^.*\bexport\s+/.test(match[0]) || /(?:^|[^\w$])export\s*$/.test(source.slice(Math.max(0, match.index - 20), match.index + 1))) continue;
    const open = source.indexOf('{', match.index);
    if (open < 0) continue;
    let depth = 0;
    let close = -1;
    for (let i = open; i < source.length; i++) {
      if (source[i] === '{') depth++;
      if (source[i] === '}') {
        depth--;
        if (depth === 0) { close = i; break; }
      }
    }
    if (close < 0) continue;
    const name = match[1];
    const outside = source.slice(0, match.index) + source.slice(close + 1);
    if (!new RegExp(`\\b${escapeRegExp(name)}\\s*\\(`).test(outside)) ranges.push([match.index, close + 1]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [start, end] of ranges) {
    if (merged.length && start <= merged[merged.length - 1][1]) merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], end);
    else merged.push([start, end]);
  }
  let out = source;
  for (let i = merged.length - 1; i >= 0; i--) {
    const [start, end] = merged[i];
    out = out.slice(0, start) + out.slice(end);
  }
  return out;
}

function hasExecutingConsumerCall(source, apiPath, exact = false, sourcePath = apiPath) {
  return executableScriptSources(sourcePath, source).some(script =>
    hasConsumerCall(withoutPlainDeadCode(script), apiPath, exact));
}

export function inspectRegister({ paths, baselinePaths, baselineTree, register, read, readBaseline, evidencePaths, readEvidence, verifyApproval }) {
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
  const baseline = Array.isArray(baselinePaths) && baselineTree === BASELINE_TREE ? new Set(baselinePaths) : null;
  const evidenceSet = register.evidence_commit === undefined ? baseline
    : Array.isArray(evidencePaths) ? new Set(evidencePaths) : null;
  const evidenceReader = register.evidence_commit === undefined ? readBaseline : readEvidence;
  if (register.evidence_commit !== undefined && !evidenceSet) errors.push('evidence_commit must be an available earlier ancestor commit');
  const baselineContents = new Map();
  function baselineRequirement(sourcePath, requirement, currentSource) {
    if (!baseline?.has(sourcePath) || typeof readBaseline !== 'function') return false;
    try {
      if (!baselineContents.has(sourcePath)) baselineContents.set(sourcePath, readBaseline(sourcePath));
      const source = baselineContents.get(sourcePath);
      const row = requirementRow(source, requirement);
      return row !== null && row === requirementRow(currentSource, requirement)
        && /^status:\s*WORKING_BASELINE_NOT_LAUNCH_AUTHORIZATION\s*$/m.test(source);
    } catch { return false; }
  }
  function immutableEvidence(path, forbidden, type) {
    if (typeof path !== 'string' || !tracked.has(path) || !evidenceSet?.has(path)
        || forbidden.includes(path) || typeof evidenceReader !== 'function') return null;
    try {
      const current = readTracked(path);
      if (typeof current !== 'string' || current !== evidenceReader(path)) return null;
      const doc = JSON.parse(current);
      if (!doc || Array.isArray(doc) || doc.type !== type || doc.version !== 1) return null;
      const approvalPath = register.evidence_approvals?.[path];
      if (typeof approvalPath !== 'string' || approvalPath === path || forbidden.includes(approvalPath)
          || approvalPath === registerPath || !tracked.has(approvalPath) || !evidenceSet.has(approvalPath)
          || typeof verifyApproval !== 'function') return null;
      const approvalSource = readTracked(approvalPath);
      if (typeof approvalSource !== 'string' || approvalSource !== evidenceReader(approvalPath)) return null;
      const approval = JSON.parse(approvalSource);
      if (!approval || Array.isArray(approval) || approval.type !== 'feature-disposition-review-approval'
          || approval.version !== 1 || approval.evidence_path !== path
          || approval.evidence_sha256 !== createHash('sha256').update(current).digest('hex')
          || !nonempty(approval.author) || !nonempty(approval.reviewer)
          || approval.author.trim() === approval.reviewer.trim()) return null;
      const context = { approval, approvalPath, approvalSource, evidencePath: path, evidenceSource: current,
        evidenceCommit: register.evidence_commit ?? BASELINE };
      return verifyApproval(context) === true ? doc : null;
    } catch { return null; }
  }
  function independentlyApprovedEvidence(path, handlerPath, route) {
    if (typeof path !== 'string' || !tracked.has(path) || !evidenceSet?.has(path)
        || typeof evidenceReader !== 'function' || typeof verifyApproval !== 'function') return false;
    try {
      const current = readTracked(path);
      if (typeof current !== 'string' || current !== evidenceReader(path)) return false;
      const approvalPath = register.evidence_approvals?.[path];
      if (typeof approvalPath !== 'string' || approvalPath === path || approvalPath === registerPath
          || !tracked.has(approvalPath) || !evidenceSet.has(approvalPath)) return false;
      const approvalSource = readTracked(approvalPath);
      if (typeof approvalSource !== 'string' || approvalSource !== evidenceReader(approvalPath)) return false;
      const approval = JSON.parse(approvalSource);
      if (!approval || Array.isArray(approval) || approval.type !== 'feature-disposition-review-approval'
          || approval.version !== 1 || approval.evidence_path !== path
          || approval.evidence_sha256 !== createHash('sha256').update(current).digest('hex')
          || !nonempty(approval.author) || !nonempty(approval.reviewer)
          || approval.author.trim() === approval.reviewer.trim()) return false;
      const handler = readTracked(handlerPath);
      if (typeof handler !== 'string' || !evidenceSet.has(handlerPath) || handler !== evidenceReader(handlerPath)) return false;
      const handlerDigest = createHash('sha256').update(handler).digest('hex');
      if (!Array.isArray(approval.orphan_reviews) || !approval.orphan_reviews.some(record =>
        record && record.handler_path === handlerPath && record.handler_sha256 === handlerDigest
        && record.route === route)) return false;
      const context = { approval, approvalPath, approvalSource, evidencePath: path, evidenceSource: current,
        evidenceCommit: register.evidence_commit ?? BASELINE,
        handlerPath, handlerDigest, consumerPath: path, route };
      return verifyApproval(context) === true;
    } catch { return false; }
  }
  const unresolved = { surfaceRequirements: 0, surfaceOwners: 0, capabilityRequirements: 0, capabilityOwners: 0 };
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
    const mapped = entry.requirement !== 'Unmapped' && tracked.has(entry.requirement_source)
      && hasRequirement(readTracked(entry.requirement_source), entry.requirement);
    if (!tracked.has(entry.requirement_source) || (entry.requirement !== 'Unmapped' && !mapped)) {
      errors.push(`${entry.path}: requirement identifier not found in tracked source`);
    }
    if (!Array.isArray(entry.evidence) || entry.evidence.length === 0 || entry.evidence.some(path => typeof path !== 'string' || !tracked.has(path))) {
      errors.push(`${entry.path}: evidence must name tracked files`);
    } else if (!entry.evidence.includes(entry.path) || !entry.evidence.includes(entry.requirement_source)) {
      errors.push(`${entry.path}: evidence must include the surface and requirement source`);
    }
    const authority = immutableEvidence(entry.authority_evidence,
      [entry.path, entry.requirement_source, registerPath], 'feature-disposition-authority');
    const source = readTracked(entry.requirement_source);
    const sourceHash = typeof source === 'string' ? createHash('sha256').update(source).digest('hex') : null;
    const supportedStatus = mapped && ['ratified', 'proposed', 'historical'].includes(entry.requirement_status)
      && Array.isArray(authority?.requirements) && authority.requirements.some(record =>
        record && record.id === entry.requirement && record.source === entry.requirement_source
        && record.source_sha256 === sourceHash && record.status === entry.requirement_status);
    const workingStatus = mapped && entry.requirement_status === 'working baseline'
        && entry.requirement_source === workingBaselineSource
        && baselineRequirement(entry.requirement_source, entry.requirement, source)
        && /^status:\s*WORKING_BASELINE_NOT_LAUNCH_AUTHORIZATION\s*$/m.test(source ?? '');
    if (entry.requirement_status !== 'Unresolved' && !workingStatus && !supportedStatus) {
      errors.push(`${entry.path}: unsupported or unsubstantiated requirement_status`);
    }
    if (!mapped || (!workingStatus && !supportedStatus)) unresolved.surfaceRequirements++;
    for (const owner of ['system_owner', 'data_owner']) {
      const verified = nonempty(entry[owner]) && entry[owner] !== 'Unresolved'
        && Array.isArray(authority?.ownership) && authority.ownership.some(record =>
          record && record.path === entry.path && record[owner] === entry[owner]);
      if (entry[owner] !== 'Unresolved' && !verified) errors.push(`${entry.path}: ${owner} lacks verified authority`);
      if (!verified) unresolved.surfaceOwners++;
    }
  }
  if (register.capabilities !== undefined && !Array.isArray(register.capabilities)) errors.push('Register capabilities must be an array');
  const capabilityIds = new Set();
  let unresolvedNonfile = 0;
  for (const capability of Array.isArray(register.capabilities) ? register.capabilities : []) {
    if (!capability || !nonempty(capability.id)) {
      errors.push('Invalid capability id');
      continue;
    }
    if (capabilityIds.has(capability.id)) errors.push(`Duplicate capability: ${capability.id}`);
    capabilityIds.add(capability.id);
    const label = `capability ${capability.id}`;
    for (const field of fields.filter(field => field !== 'path')) {
      if (!nonempty(capability[field])) errors.push(`${label}: missing ${field}`);
    }
    if (!dispositions.has(capability.disposition)) errors.push(`${label}: invalid disposition`);
    const source = readTracked(capability.requirement_source);
    const mapped = capability.requirement !== 'Unmapped'
      && tracked.has(capability.requirement_source) && hasRequirement(source, capability.requirement);
    if (!tracked.has(capability.requirement_source) || (capability.requirement !== 'Unmapped' && !mapped)) {
      errors.push(`${label}: requirement identifier not found in tracked source`);
    }
    if (!Array.isArray(capability.evidence) || !capability.evidence.includes(capability.requirement_source)
        || capability.evidence.some(path => typeof path !== 'string' || !tracked.has(path))) {
      errors.push(`${label}: evidence must name tracked files including requirement source`);
    }
    const authority = immutableEvidence(capability.authority_evidence,
      [capability.requirement_source, registerPath], 'feature-disposition-authority');
    const sourceHash = typeof source === 'string' ? createHash('sha256').update(source).digest('hex') : null;
    const supportedStatus = mapped && ['ratified', 'proposed', 'historical'].includes(capability.requirement_status)
      && Array.isArray(authority?.requirements) && authority.requirements.some(record =>
        record && record.id === capability.requirement && record.source === capability.requirement_source
        && record.source_sha256 === sourceHash && record.status === capability.requirement_status);
    const workingStatus = mapped && capability.requirement_status === 'working baseline'
      && capability.requirement_source === workingBaselineSource
      && baselineRequirement(capability.requirement_source, capability.requirement, source)
      && /^status:\s*WORKING_BASELINE_NOT_LAUNCH_AUTHORIZATION\s*$/m.test(source ?? '');
    if (capability.requirement_status !== 'Unresolved' && !workingStatus && !supportedStatus) {
      errors.push(`${label}: unsupported or unsubstantiated requirement_status`);
    }
    if (!mapped || (!workingStatus && !supportedStatus)) unresolved.capabilityRequirements++;
    let capabilityUnresolved = !mapped || (!workingStatus && !supportedStatus);
    for (const owner of ['system_owner', 'data_owner']) {
      const verified = nonempty(capability[owner]) && capability[owner] !== 'Unresolved'
        && Array.isArray(authority?.ownership) && authority.ownership.some(record =>
          record && record.capability === capability.id && record[owner] === capability[owner]);
      if (capability[owner] !== 'Unresolved' && !verified) errors.push(`${label}: ${owner} lacks verified authority`);
      if (!verified) unresolved.capabilityOwners++;
      if (!verified) capabilityUnresolved = true;
    }
    if (capabilityUnresolved) unresolvedNonfile++;
  }
  for (const exclusion of Array.isArray(register.exclusions) ? register.exclusions : []) {
    if (!exclusion || typeof exclusion.path !== 'string' || !tracked.has(exclusion.path)) {
      errors.push(`Invalid exclusion: ${exclusion?.path ?? '(missing)'}`);
      continue;
    }
    if (!nonempty(exclusion.rationale)) errors.push(`${exclusion.path}: exclusion missing rationale`);
    if (!isExcludable(exclusion.path, exclusion.classification, readTracked(exclusion.path))) {
      errors.push(`${exclusion.path}: path or classification is not eligible for exclusion`);
    }
    if (exclusions.has(exclusion.path)) errors.push(`Duplicate exclusion: ${exclusion.path}`);
    if (entries.has(exclusion.path)) errors.push(`Surface also excluded: ${exclusion.path}`);
    exclusions.set(exclusion.path, exclusion);
  }
  const unmapped = paths.filter(path => !entries.has(path) && !exclusions.has(path)).sort();
  const allApiHandlers = paths.filter(path => /^api\/[^/]+\.js$/.test(path)).sort();
  const publicSources = paths.filter(path => /^public\/.*\.(?:html|js|mjs)$/.test(path)
    && (path.endsWith('.html') ? !/(?:^|\/)(?:tests?|__tests__|fixtures?|mocks?)(?:\/|$)|(?:^|[.\-_])(?:test|spec|mock|fixture)(?:[.\-_]|$)/i.test(path) : operational(path)))
    .map(path => ({ path, source: readTracked(path) }));
  const lexicalReferences = allApiHandlers.filter(path =>
    publicSources.some(item => hasExecutingConsumerCall(item.source, path, false, item.path))).sort();
  const orphanCandidates = allApiHandlers.filter(path => !lexicalReferences.includes(path)).sort();
  const unresolvedOrphans = allApiHandlers.filter(path => {
    const review = entries.get(path)?.orphan_review;
    return !review || !nonempty(review.rationale) || !Array.isArray(review.evidence)
      || !review.evidence.length || review.evidence.some(file => typeof file !== 'string' || !tracked.has(file))
      || !review.evidence.some(file => file !== path && file !== registerPath && operational(file)
        && hasExecutingConsumerCall(readTracked(file), path, false, file)
        && independentlyApprovedEvidence(file, path, `/api/${path.slice(4, -3)}`));
  });
  const inventory = immutableEvidence(register.integration_inventory, [registerPath], 'feature-disposition-integration-inventory');
  const integrationVerified = !!(inventory && nonempty(inventory.scope) && Array.isArray(inventory.integrations)
    && (inventory.integrations.length > 0 || nonempty(inventory.absence_basis))
    && inventory.integrations.every(item => item && nonempty(item.name) && nonempty(item.endpoint)
      && typeof item.consumer === 'string' && tracked.has(item.consumer) && operational(item.consumer)
      && hasExecutingConsumerCall(readTracked(item.consumer), item.endpoint, true, item.consumer)));
  if (register.integration_inventory !== undefined && !integrationVerified) errors.push('integration_inventory requires independent immutable structured evidence');
  const capabilityInventory = immutableEvidence(register.capability_inventory,
    [registerPath, register.integration_inventory], 'feature-disposition-capability-inventory');
  const inventoryIds = capabilityInventory?.capabilities;
  const capabilityInventoryVerified = !!(capabilityInventory && nonempty(capabilityInventory.scope)
    && Array.isArray(inventoryIds) && (inventoryIds.length > 0 || nonempty(capabilityInventory.absence_basis))
    && inventoryIds.every(item => item && nonempty(item.id) && nonempty(item.description) && capabilityIds.has(item.id))
    && new Set(inventoryIds.map(item => item.id)).size === inventoryIds.length
    && inventoryIds.length === capabilityIds.size);
  if (register.capability_inventory !== undefined && !capabilityInventoryVerified) errors.push('capability_inventory requires independent immutable structured evidence matching capability IDs');
  const completeness = {
    inventory: unmapped.length === 0,
    orphanReviews: unresolvedOrphans.length === 0,
    requirements: unresolved.surfaceRequirements === 0,
    owners: unresolved.surfaceOwners === 0,
    capabilities: Array.isArray(register.capabilities) && capabilityInventoryVerified && unresolvedNonfile === 0,
    integrations: integrationVerified,
  };
  return {
    baseline: BASELINE, baselineTree: BASELINE_TREE, baselineAvailable: baseline !== null,
    newPaths: baseline ? paths.filter(path => !baseline.has(path)).sort() : null,
    removedPaths: baseline ? baselinePaths.filter(path => !tracked.has(path)).sort() : null,
    integrationCoverage: integrationVerified ? 'attested; external completeness cannot be independently established' : 'not assessed; tracked-file inventory cannot establish external integration completeness',
    assertionCoverage: 'attestations and referenced consumer calls do not independently certify real-world assertions',
    completeness, unresolved, capabilities: capabilityIds.size, unresolvedNonfile,
    surfaces: paths.length, total: paths.length, mapped: entries.size,
    excludedCount: exclusions.size, unmappedCount: unmapped.length, excluded: [...exclusions.keys()].sort(), unmapped,
    orphanCandidates, lexicalReferences, unresolvedOrphans, errors,
  };
}

export function exitStatus(result, strict) {
  return result.errors.length || (strict && (!result.baselineAvailable
    || Object.values(result.completeness).some(value => !value))) ? 1 : 0;
}

export function main(args = process.argv.slice(2), git = args => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), read = path => readFileSync(path, 'utf8'), log = console.log, verifyApproval) {
  const paths = git(['ls-files', '-z']).split('\0').filter(Boolean);
  let baselinePaths, baselineTree;
  try {
    if (git(['cat-file', '-t', BASELINE]).trim() !== 'commit') throw new Error('not a commit');
    baselineTree = git(['rev-parse', `${BASELINE}^{tree}`]).trim();
    if (baselineTree === BASELINE_TREE) baselinePaths = git(['ls-tree', '-r', '-z', '--name-only', BASELINE]).split('\0').filter(Boolean);
  } catch {
    // Shallow clones must fetch the pinned commit; never substitute HEAD.
  }
  const readBaseline = path => git(['show', `${BASELINE}:${path}`]);
  const register = JSON.parse(read(registerPath));
  let evidencePaths;
  if (typeof register.evidence_commit === 'string' && /^[0-9a-f]{40}$/.test(register.evidence_commit)) {
    try {
      if (git(['cat-file', '-t', register.evidence_commit]).trim() !== 'commit'
          || git(['rev-parse', 'HEAD']).trim() === register.evidence_commit) throw new Error('not an earlier commit');
      git(['merge-base', '--is-ancestor', register.evidence_commit, 'HEAD']);
      evidencePaths = git(['ls-tree', '-r', '-z', '--name-only', register.evidence_commit]).split('\0').filter(Boolean);
    } catch { /* Missing or unrelated evidence must not be trusted. */ }
  }
  const readEvidence = path => git(['show', `${register.evidence_commit}:${path}`]);
  const result = inspectRegister({ paths, baselinePaths, baselineTree, register, read, readBaseline, evidencePaths, readEvidence, verifyApproval });
  log(JSON.stringify(result, null, 2));
  return exitStatus(result, args.includes('--check'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main();
