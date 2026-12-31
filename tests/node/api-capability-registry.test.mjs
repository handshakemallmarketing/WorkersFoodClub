import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../server/app.mjs';
import { apiCapabilityRegistry, createApiCapabilityRegistry } from '../../lib/api-capability-registry.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const manifest = JSON.parse(readFileSync(path.join(repo, 'config/api-capabilities.json'), 'utf8'));
const standardDefaults = {
  environments: ['preview', 'production'],
  scope: 'Unresolved; preserve current handler checks.',
  activation: 'preserve-existing-handler-controls',
  owner: 'Unresolved',
  policy: 'Synthetic handler policy',
  consumer: 'Unresolved',
  effects: 'Synthetic handler effects',
  requirement: 'Unresolved',
};

test('baseline registrations cover every API handler and its explicit method branches', () => {
  const handlers = manifest.handlers.filter(route => route.source.startsWith('api/'));
  const discovered = readdirSync(path.join(repo, 'api'))
    .filter(file => file.endsWith('.js')).sort();
  assert.equal(handlers.length, discovered.length);
  assert.deepEqual(handlers.map(route => route.source).sort(), discovered.map(file => `api/${file}`));
  for (const route of handlers) {
    const source = readFileSync(path.join(repo, route.source), 'utf8');
    const methods = [...new Set([...source.matchAll(
      /\b(?:req|request)\.method\s*(?:===|!==|==|!=)\s*['"](GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)['"]/g,
    )].map(match => match[1]))].sort();
    assert.deepEqual([...route.methods].sort(), methods, route.path);
  }
});

test('aliases, all exact mounts, patterns and declared jobs have explicit registrations', () => {
  const routeConfig = JSON.parse(readFileSync(path.join(repo, 'config/routes.json'), 'utf8'));
  const apiAliases = routeConfig.rewrites.filter(rule => rule.destination.startsWith('/api/'));
  assert.deepEqual(manifest.aliases.map(alias => alias.path).sort(), apiAliases.map(alias => alias.source).sort());
  for (const alias of manifest.aliases) {
    const rule = apiAliases.find(item => item.source === alias.path);
    const target = new URL(rule.destination, 'http://localhost');
    assert.equal(alias.target, target.pathname);
    assert.equal(alias.query.probe, target.searchParams.get('probe'));
  }
  const configuredRedirects = routeConfig.redirects;
  assert.deepEqual(manifest.redirects.map(route => route.path).sort(),
    configuredRedirects.map(route => route.source).sort());
  for (const route of manifest.redirects) {
    const configured = configuredRedirects.find(item => item.source === route.path);
    assert.equal(route.target, new URL(configured.destination, 'http://localhost').pathname);
  }

  const mountSource = readFileSync(path.join(repo, 'worker-app/mount.mjs'), 'utf8');
  const exactSource = /const EXACT = new Set\(\[(.*?)\]\);/s.exec(mountSource)[1];
  const exact = [...exactSource.matchAll(/'([^']+)'/g)].map(match => match[1]).sort();
  assert.equal(manifest.mounts.length, exact.length);
  assert.deepEqual(manifest.mounts.map(route => route.path).sort(), exact);
  const patternSource = /const PATTERNS = \[(.*?)\];/s.exec(mountSource)[1];
  const patterns = patternSource.split(',').map(literal => {
    const firstSlash = literal.indexOf('/');
    const lastSlash = literal.lastIndexOf('/');
    return literal.slice(firstSlash + 1, lastSlash)
      .replaceAll('\\/', '/').replaceAll('\\d', '[0-9]');
  }).sort();
  assert.deepEqual(manifest.patterns.map(route => route.pattern).sort(), patterns);

  const jobs = JSON.parse(readFileSync(path.join(repo, 'config/jobs.json'), 'utf8')).jobs;
  assert.deepEqual(manifest.handlers.filter(route => route.kind === 'job').map(route => route.path).sort(),
    jobs.map(job => job.path).sort());
});

test('every registration records explicit defaults without inventing policy or ownership', () => {
  assert.equal(manifest.defaultDisposition, 'deny');
  for (const entry of apiCapabilityRegistry.entries) {
    for (const field of ['environments', 'scope', 'activation', 'owner', 'policy', 'consumer', 'effects', 'requirement', 'source']) {
      assert.ok(entry[field] !== undefined && entry[field] !== '', `${entry.path}:${field}`);
    }
    assert.equal(entry.owner, 'Unresolved', entry.path);
  }
  assert.equal(apiCapabilityRegistry.resolve({
    path: '/api/member-orders', method: 'GET', environment: 'production',
  }).ok, true);
  assert.equal(apiCapabilityRegistry.resolve({
    path: '/api/build-info', effectivePath: '/api/db-health',
    query: new URLSearchParams('probe=build-info'), method: 'GET', environment: 'production',
  }).ok, true);
  assert.equal(apiCapabilityRegistry.resolve({
    path: '/api/build-info', effectivePath: '/api/db-health',
    query: new URLSearchParams('probe=identity-readiness'), method: 'GET', environment: 'production',
  }).status, 404);
  assert.deepEqual(apiCapabilityRegistry.resolve({
    path: '/api/not-registered', method: 'GET', environment: 'production',
  }), { ok: false, status: 404, error: 'NOT_FOUND' });
  assert.equal(apiCapabilityRegistry.resolve({
    path: '/events/42.ics', method: 'GET', environment: 'preview',
  }).ok, true);
  assert.equal(apiCapabilityRegistry.resolve({
    path: '/events/not-a-number.ics', method: 'GET', environment: 'preview',
  }).status, 404);
  assert.equal(apiCapabilityRegistry.resolve({
    path: '/events/42.ics', method: 'POST', environment: 'preview',
  }).status, 405);
});

function fixtureRegistry() {
  return createApiCapabilityRegistry({
    version: 1, defaultDisposition: 'deny', defaults: standardDefaults,
    handlers: [
      { path: '/api/member', methods: ['GET', 'POST'], source: 'fixture' },
      { path: '/api/job', methods: ['GET'], source: 'fixture', kind: 'job' },
      { path: '/api/preview-only', methods: ['GET'], source: 'fixture', environments: ['preview'] },
      { path: '/api/pending', methods: ['GET'], source: 'fixture', activation: 'pending' },
    ],
    aliases: [{ path: '/api/member-alias', methods: ['GET'], source: 'fixture', target: '/api/member', query: {} }],
    redirects: [],
    mounts: [{ path: '/api/mounted', methods: ['POST'], source: 'fixture' }],
    patterns: [],
  });
}

test('direct, alias, mounted and job dispatch preserve existing handler checks and side-effect boundaries', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'wfc-api-capability-'));
  const apiDir = path.join(root, 'api'), publicDir = path.join(root, 'public');
  mkdirSync(apiDir); mkdirSync(publicDir);
  writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
  writeFileSync(path.join(apiDir, 'member.js'), `export default (req,res)=>{
    globalThis.__capabilityCalls++;
    const token=req.headers.authorization;
    if(token==='stale') return res.status(401).json({error:'STALE'});
    if(token!=='member') return res.status(403).json({error:'WRONG_ACTOR'});
    if(req.method==='GET') globalThis.__capabilityReads++;
    if(req.method==='POST') globalThis.__capabilityWrites++;
    return res.status(200).json({query:req.query});
  };`);
  writeFileSync(path.join(apiDir, 'job.js'), `export default (req,res)=>{
    if(req.headers.authorization!=='cron') return res.status(401).json({error:'CRON_AUTHORITY_REQUIRED'});
    globalThis.__capabilityJobs++;
    return res.status(200).json({ok:true});
  };`);
  writeFileSync(path.join(apiDir, 'preview-only.js'), 'export default (req,res)=>res.status(200).json({ok:true});');
  writeFileSync(path.join(apiDir, 'pending.js'), 'export default (req,res)=>res.status(200).json({ok:true});');
  writeFileSync(path.join(apiDir, 'unregistered.js'), 'globalThis.__unregisteredImported=true;export default (req,res)=>res.status(200).json({ok:true});');

  globalThis.__capabilityCalls = 0;
  globalThis.__capabilityReads = 0;
  globalThis.__capabilityWrites = 0;
  globalThis.__capabilityJobs = 0;
  delete globalThis.__unregisteredImported;
  let mountedWrites = 0;
  const extension = {
    matches: pathname => pathname === '/api/mounted' || pathname === '/api/unregistered-mount',
    handle: async (req, res) => {
      if (req.headers.authorization !== 'employee') return res.status(403).json({ error: 'WRONG_ACTOR' });
      mountedWrites++;
      return res.status(200).json({ ok: true });
    },
  };
  const server = createApp({
    env: { APP_ENV: 'production' }, apiDir, publicDir,
    rewrites: [{ source: '/api/member-alias', destination: '/api/member?view=alias' }],
    extension, capabilityRegistry: fixtureRegistry(),
  });
  await new Promise(resolve => server.listen(0, resolve));
  const request = (url, options = {}) => fetch(`http://127.0.0.1:${server.address().port}${url}`, {
    redirect: 'manual', ...options,
  });
  try {
    assert.equal((await request('/api/member', { headers: { authorization: 'wrong-actor' } })).status, 403);
    assert.equal((await request('/api/member', { headers: { authorization: 'stale' } })).status, 401);
    assert.equal(globalThis.__capabilityReads, 0);
    assert.equal(globalThis.__capabilityWrites, 0);

    assert.equal((await request('/api/member', { method: 'DELETE' })).status, 405);
    assert.equal((await request('/api/member-alias', { headers: { authorization: 'member' } })).status, 200);
    assert.equal(globalThis.__capabilityReads, 1);
    const aliasBody = await (await request('/api/member-alias', { headers: { authorization: 'member' } })).json();
    assert.equal(aliasBody.query.view, 'alias');
    assert.equal((await request('/api/member', { method: 'POST', headers: { authorization: 'member' } })).status, 200);
    assert.equal(globalThis.__capabilityWrites, 1);

    assert.equal((await request('/api/job')).status, 401);
    assert.equal(globalThis.__capabilityJobs, 0);
    assert.equal((await request('/api/job', { headers: { authorization: 'cron' } })).status, 200);
    assert.equal(globalThis.__capabilityJobs, 1);

    assert.equal((await request('/api/mounted', { method: 'GET' })).status, 405);
    assert.equal(mountedWrites, 0);
    assert.equal((await request('/api/mounted', { method: 'POST', headers: { authorization: 'wrong-actor' } })).status, 403);
    assert.equal(mountedWrites, 0);
    assert.equal((await request('/api/mounted', { method: 'POST', headers: { authorization: 'employee' } })).status, 200);
    assert.equal(mountedWrites, 1);

    assert.equal((await request('/api/unregistered')).status, 404);
    assert.equal(globalThis.__unregisteredImported, undefined);
    assert.equal((await request('/api/unregistered-mount', { method: 'POST' })).status, 404);
    assert.equal(mountedWrites, 1);
    assert.equal((await request('/api/preview-only')).status, 503);
    assert.equal((await request('/api/pending')).status, 503);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    delete globalThis.__capabilityCalls;
    delete globalThis.__capabilityReads;
    delete globalThis.__capabilityWrites;
    delete globalThis.__capabilityJobs;
  }
});

test('ambiguous registered patterns fail closed instead of selecting by declaration order', () => {
  const registry = createApiCapabilityRegistry({
    version: 1, defaultDisposition: 'deny', defaults: standardDefaults,
    handlers: [], aliases: [], redirects: [], mounts: [],
    patterns: [
      { path: '/events/{id}.ics', pattern: '^/events/[0-9]+\\.ics$', methods: ['GET'], source: 'one' },
      { path: '/events/{number}.ics', pattern: '^/events/[0-9]+\\.ics$', methods: ['GET'], source: 'two' },
    ],
  });
  assert.equal(registry.resolve({
    path: '/events/42.ics', method: 'GET', environment: 'preview',
  }).status, 404);
});

test('dispatch cannot borrow another kind of registration', async t => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'wfc-dispatch-binding-'));
  const apiDir = path.join(root, 'api'), publicDir = path.join(root, 'public');
  mkdirSync(apiDir); mkdirSync(publicDir);
  writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
  for (const name of ['login', 'signup', 'member', 'job', 'pattern']) {
    writeFileSync(path.join(apiDir, `${name}.js`),
      `globalThis.__dispatchImports++;export default (req,res)=>{globalThis.__dispatchEffects++;res.status(200).json({ok:true})}`);
  }
  const registry = createApiCapabilityRegistry({
    version: 1, defaultDisposition: 'deny', defaults: standardDefaults,
    handlers: [
      { path: '/api/member', methods: ['GET'], source: 'api/member.js' },
      { path: '/api/job', methods: ['GET'], source: 'api/job.js', kind: 'job' },
    ],
    aliases: [{ path: '/api/alias', methods: ['GET'], source: 'config/routes.json', target: '/api/member', query: {} }],
    redirects: [{ path: '/api/redirect', methods: ['GET'], source: 'config/routes.json', target: '/join' }],
    mounts: [
      { path: '/api/login', methods: ['POST'], source: 'worker-app/worker.mjs' },
      { path: '/api/signup', methods: ['*'], source: 'worker-app/mount.mjs', activation: 'retired-tombstone' },
    ],
    patterns: [{ path: '/api/{name}', pattern: '^/api/(?:pattern|member)$', methods: ['GET'], source: 'worker-app/worker.mjs' }],
  });
  const rewrites = [{ source: '/api/alias', destination: '/api/member' }];
  const run = async (extension, url, method = 'GET', redirects = []) => {
    const server = createApp({ env: { APP_ENV: 'production' }, apiDir, publicDir, rewrites, redirects, extension, capabilityRegistry: registry });
    await new Promise(resolve => server.listen(0, resolve));
    try { return (await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, redirect: 'manual' })).status; }
    finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  };
  globalThis.__dispatchImports = 0;
  globalThis.__dispatchEffects = 0;
  try {
    await t.test('missing or non-claiming extension cannot dispatch mount handlers as Node files', async () => {
      for (const extension of [null, { matches: () => false, handle: () => { throw new Error('unexpected'); } }]) {
        assert.equal(await run(extension, '/api/login', 'POST'), 404);
        assert.equal(await run(extension, '/api/signup', 'POST'), 404);
        assert.equal(await run(extension, '/api/pattern'), 404);
      }
    });
    await t.test('extension cannot claim handler, job, or alias targets', async () => {
      const extension = { matches: () => true, handle: (_req, res) => { globalThis.__dispatchEffects++; res.end(); } };
      for (const url of ['/api/member', '/api/job', '/api/alias']) assert.equal(await run(extension, url), 404, url);
    });
    await t.test('redirect cannot consume a handler registration', async () => {
      assert.equal(await run(null, '/api/member', 'GET', [{ source: '/api/member', destination: '/api/member', permanent: true }]), 404);
    });
    await t.test('extension with a different dispatcher source cannot consume a mount registration', async () => {
      const extension = {
        capabilitySource: 'other/extension.mjs',
        matches: pathname => pathname === '/api/signup',
        handle: (_req, res) => { globalThis.__dispatchEffects++; res.end(); },
      };
      assert.equal(await run(extension, '/api/signup', 'POST'), 404);
    });
    await t.test('matched mount retains tombstone behavior', async () => {
      const extension = {
        capabilitySource: 'worker-app/mount.mjs',
        matches: pathname => pathname === '/api/signup',
        handle: (_req, res) => { res.writeHead(410); res.end(); },
      };
      assert.equal(await run(extension, '/api/signup', 'POST'), 410);
    });
    assert.equal(globalThis.__dispatchImports, 0);
    assert.equal(globalThis.__dispatchEffects, 0);
  } finally {
    delete globalThis.__dispatchImports;
    delete globalThis.__dispatchEffects;
  }
});
