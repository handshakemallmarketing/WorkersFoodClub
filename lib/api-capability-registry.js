import { readFileSync } from 'node:fs';

const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const requiredDefaults = ['scope', 'activation', 'owner', 'policy', 'consumer', 'effects', 'requirement'];

function assertText(value, label) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`API_CAPABILITY_INVALID:${label}`);
}

function addEntry(entries, defaults, route, kind) {
  if (!route || typeof route !== 'object' || Array.isArray(route)) throw new Error(`API_CAPABILITY_INVALID:${kind}`);
  const entry = { ...defaults, ...route, kind };
  if (typeof entry.path !== 'string' || !entry.path.startsWith('/')) throw new Error(`API_CAPABILITY_INVALID_PATH:${kind}`);
  if (!Array.isArray(entry.methods) || entry.methods.length === 0 ||
      entry.methods.some(method => method !== '*' && !METHODS.has(method)) ||
      new Set(entry.methods).size !== entry.methods.length) throw new Error(`API_CAPABILITY_INVALID_METHODS:${entry.path}`);
  if (!Array.isArray(entry.environments) || entry.environments.length === 0 ||
      entry.environments.some(environment => !['preview', 'production'].includes(environment)) ||
      new Set(entry.environments).size !== entry.environments.length) throw new Error(`API_CAPABILITY_INVALID_ENVIRONMENTS:${entry.path}`);
  if (entry.methods.includes('*') && entry.methods.length !== 1)
    throw new Error(`API_CAPABILITY_INVALID_WILDCARD_METHODS:${entry.path}`);
  for (const field of requiredDefaults) assertText(entry[field], `${entry.path}:${field}`);
  assertText(entry.source, `${entry.path}:source`);
  if (['alias', 'redirect'].includes(kind)) {
    assertText(entry.target, `${entry.path}:target`);
    if (!entry.target.startsWith('/')) throw new Error(`API_CAPABILITY_INVALID_TARGET:${entry.path}`);
  }
  if (kind === 'redirect' && entry.methods.some(method => !['GET', 'HEAD'].includes(method)))
    throw new Error(`API_CAPABILITY_INVALID_REDIRECT_METHODS:${entry.path}`);
  if (kind === 'redirect' && ![307, 308].includes(entry.status))
    throw new Error(`API_CAPABILITY_INVALID_REDIRECT_STATUS:${entry.path}`);
  if (kind === 'alias' && entry.query === undefined)
    throw new Error(`API_CAPABILITY_ALIAS_QUERY_REQUIRED:${entry.path}`);
  if (!['preserve-existing-handler-controls', 'retired-tombstone', 'pending'].includes(entry.activation))
    throw new Error(`API_CAPABILITY_INVALID_ACTIVATION:${entry.path}`);
  if (entry.methods.includes('*') && entry.activation !== 'retired-tombstone')
    throw new Error(`API_CAPABILITY_WILDCARD_METHODS_NOT_ALLOWED:${entry.path}`);
  entry.methods = Object.freeze([...entry.methods]);
  entry.environments = Object.freeze([...entry.environments]);
  if (entry.query !== undefined) {
    if (!entry.query || typeof entry.query !== 'object' || Array.isArray(entry.query) ||
        Object.values(entry.query).some(value => typeof value !== 'string'))
      throw new Error(`API_CAPABILITY_INVALID_ALIAS_QUERY:${entry.path}`);
    entry.query = Object.freeze({ ...entry.query });
  }
  entries.push(Object.freeze(entry));
}

export function createApiCapabilityRegistry(manifest) {
  if (!manifest || manifest.version !== 1 || manifest.defaultDisposition !== 'deny' ||
      !manifest.defaults || !Array.isArray(manifest.handlers) || !Array.isArray(manifest.aliases) ||
      !Array.isArray(manifest.mounts) || !Array.isArray(manifest.patterns) ||
      !Array.isArray(manifest.redirects))
    throw new Error('API_CAPABILITY_MANIFEST_INVALID');
  for (const field of requiredDefaults) assertText(manifest.defaults[field], `defaults:${field}`);
  assertText(manifest.mountDispatcher, 'mountDispatcher');
  const mountDispatcher = manifest.mountDispatcher;
  if (!Array.isArray(manifest.defaults.environments) || manifest.defaults.environments.length === 0)
    throw new Error('API_CAPABILITY_DEFAULT_ENVIRONMENTS_INVALID');

  const entries = [];
  for (const route of manifest.handlers) {
    if (route.kind && !['handler', 'job'].includes(route.kind)) throw new Error('API_CAPABILITY_INVALID_HANDLER_KIND');
    addEntry(entries, manifest.defaults, route, route.kind || 'handler');
  }
  for (const route of manifest.aliases) addEntry(entries, manifest.defaults, route, 'alias');
  for (const route of manifest.redirects) addEntry(entries, manifest.defaults, route, 'redirect');
  for (const route of manifest.mounts) addEntry(entries, manifest.defaults, route, 'mount');
  for (const route of manifest.patterns) {
    addEntry(entries, manifest.defaults, route, 'mount-pattern');
    try { new RegExp(route.pattern); } catch { throw new Error(`API_CAPABILITY_INVALID_PATTERN:${route.path}`); }
    if (typeof route.pattern !== 'string' || !route.pattern.startsWith('^') || !route.pattern.endsWith('$'))
      throw new Error(`API_CAPABILITY_UNBOUNDED_PATTERN:${route.path}`);
  }

  const routeMethods = new Set();
  const paths = new Set();
  for (const entry of entries) {
    if (entry.kind !== 'mount-pattern' && paths.has(entry.path))
      throw new Error(`API_CAPABILITY_DUPLICATE_PATH:${entry.path}`);
    if (entry.kind !== 'mount-pattern') paths.add(entry.path);
    for (const method of entry.methods) {
      const key = `${entry.path}\n${method}`;
      if (routeMethods.has(key)) throw new Error(`API_CAPABILITY_DUPLICATE:${entry.path}:${method}`);
      routeMethods.add(key);
    }
  }
  const byPath = new Map(entries.filter(entry => entry.kind !== 'mount-pattern').map(entry => [entry.path, entry]));
  for (const alias of entries.filter(entry => entry.kind === 'alias')) {
    const target = byPath.get(alias.target);
    if (!target || !['handler', 'job'].includes(target.kind) ||
        alias.methods.some(method => !target.methods.includes(method)))
      throw new Error(`API_CAPABILITY_ALIAS_TARGET_INVALID:${alias.path}`);
  }
  const patterns = entries.filter(entry => entry.kind === 'mount-pattern')
    .map(entry => ({ entry, matcher: new RegExp(entry.pattern) }));

  function lookup(path) {
    const exact = byPath.get(path);
    if (exact) return exact;
    const matches = patterns.filter(({ matcher }) => matcher.test(path)).map(({ entry }) => entry);
    if (matches.length > 1) return { ambiguous: true };
    return matches[0] || null;
  }

  function resolve({ path, effectivePath = path, query, method, environment, dispatcher }) {
    const entry = lookup(path);
    if (entry?.ambiguous) return { ok: false, status: 404, error: 'NOT_FOUND' };
    if (!entry || !dispatcher)
      return { ok: false, status: 404, error: 'NOT_FOUND' };
    if (!entry.environments.includes(environment))
      return { ok: false, status: 503, error: 'CAPABILITY_ENVIRONMENT_DENIED' };
    if (entry.activation === 'pending')
      return { ok: false, status: 503, error: 'CAPABILITY_NOT_ACTIVE' };
    if (entry.activation === 'retired-tombstone' &&
        (!['mount', 'mount-pattern'].includes(entry.kind) || dispatcher?.kind !== 'extension' ||
         dispatcher.source !== mountDispatcher))
      return { ok: false, status: 404, error: 'NOT_FOUND' };
    if (!entry.methods.includes('*') && !entry.methods.includes(method))
      return { ok: false, status: 405, error: 'METHOD_NOT_ALLOWED', allow: entry.methods };
    if (['alias', 'redirect'].includes(entry.kind) && entry.target !== effectivePath)
      return { ok: false, status: 404, error: 'NOT_FOUND' };
    if (entry.kind === 'alias') {
      const params = query instanceof URLSearchParams ? query : new URLSearchParams(query);
      if (Object.entries(entry.query || {}).some(([key, value]) => params.get(key) !== value))
        return { ok: false, status: 404, error: 'NOT_FOUND' };
    }
    if (!['alias', 'redirect'].includes(entry.kind) && path !== effectivePath)
      return { ok: false, status: 404, error: 'NOT_FOUND' };
    if (entry.kind === 'alias') {
      const target = byPath.get(entry.target);
      if (!target.environments.includes(environment) || target.activation !== 'preserve-existing-handler-controls')
        return { ok: false, status: 503, error: 'CAPABILITY_NOT_ACTIVE' };
    }
    const target = entry.kind === 'alias' ? byPath.get(entry.target) : entry;
    const matches = dispatcher.kind === 'redirect'
      ? entry.kind === 'redirect' && entry.source === dispatcher.source &&
        entry.target === dispatcher.destination && entry.status === dispatcher.status
      : dispatcher.kind === 'extension'
        ? ['mount', 'mount-pattern'].includes(entry.kind) && dispatcher.source === mountDispatcher
        : dispatcher.kind === 'handler'
          ? ['handler', 'job'].includes(target.kind) && ['handler', 'job', 'alias'].includes(entry.kind) &&
            target.source === dispatcher.source && (entry.kind !== 'alias' || entry.source === 'config/routes.json')
          : false;
    if (!matches) return { ok: false, status: 404, error: 'NOT_FOUND' };
    return { ok: true, entry };
  }

  return Object.freeze({
    entries: Object.freeze(entries),
    resolve,
    isRedirect: path => byPath.get(path)?.kind === 'redirect',
  });
}

const manifestUrl = new URL('../config/api-capabilities.json', import.meta.url);
export const apiCapabilityRegistry = createApiCapabilityRegistry(
  JSON.parse(readFileSync(manifestUrl, 'utf8')),
);
