import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../../server/app.mjs';
import { createApiCapabilityRegistry } from '../../lib/api-capability-registry.js';

const root = mkdtempSync(path.join(tmpdir(), 'wfc-server-'));
const apiDir = path.join(root, 'api'), publicDir = path.join(root, 'public');
mkdirSync(apiDir); mkdirSync(publicDir); mkdirSync(path.join(root, 'lib'));
writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
writeFileSync(path.join(root, 'lib', 'x.js'), 'secret');
writeFileSync(path.join(publicDir, 'join.html'), '<h1>join</h1>');
writeFileSync(path.join(apiDir, 'db-health.js'), 'export default (req,res)=>res.status(200).json({url:req.url,query:req.query});');
writeFileSync(path.join(apiDir, 'echo.js'), 'export default (req,res)=>res.status(200).json({body:req.body});');
writeFileSync(path.join(apiDir, 'boom.js'), 'export default async()=>{throw new Error("boom")};');
writeFileSync(path.join(apiDir, 'raw.js'), 'export const config={api:{bodyParser:false}};export default async(req,res)=>{const c=[];for await(const x of req)c.push(x);res.status(200).json({raw:Buffer.concat(c).toString("utf8")});};');
writeFileSync(path.join(apiDir, 'unregistered.js'), 'globalThis.__unregisteredCapabilityInvoked=true;export default (req,res)=>res.status(200).json({ok:true});');
const rewrites = [{ source: '/join', destination: '/join.html' }, { source: '/api/build-info', destination: '/api/db-health?probe=build-info' }];
const redirects = [{ source: '/signup', destination: '/join', permanent: true }];
const capabilityRegistry = createApiCapabilityRegistry({
  version: 1, defaultDisposition: 'deny', mountDispatcher: 'worker-app/mount.mjs',
  defaults: {
    environments: ['preview', 'production'], scope: 'synthetic fixture', activation: 'preserve-existing-handler-controls',
    owner: 'test', policy: 'test handler', consumer: 'test', effects: 'test', requirement: 'test',
  },
  handlers: [
    { path: '/api/db-health', methods: ['GET'], source: 'api/db-health.js' },
    { path: '/api/echo', methods: ['GET', 'POST'], source: 'api/echo.js' },
    { path: '/api/boom', methods: ['GET'], source: 'api/boom.js' },
    { path: '/api/raw', methods: ['POST'], source: 'api/raw.js' },
  ],
  aliases: [{ path: '/api/build-info', methods: ['GET'], source: 'config/routes.json', target: '/api/db-health', query: { probe: 'build-info' } }],
  redirects: [{ path: '/signup', methods: ['GET', 'HEAD'], source: 'config/routes.json', target: '/join', status: 308 }],
  mounts: [], patterns: [],
});

async function call(url, { env = { APP_ENV: 'production' }, method = 'GET', body, headers = {} } = {}) {
  const server = createApp({ env, apiDir, publicDir, rewrites, redirects, capabilityRegistry });
  await new Promise((r) => server.listen(0, r));
  try {
    return await new Promise((resolve, reject) => {
      const q = http.request({ port: server.address().port, path: url, method, headers }, (res) => {
        let text = ''; res.on('data', (d) => { text += d; }); res.on('end', () => resolve({ status: res.statusCode, text, headers: res.headers }));
      });
      q.on('error', reject); q.end(body);
    });
  } finally { server.close(); }
}

test('serves pages through rewrites', async () => {
  assert.equal((await call('/join')).text, '<h1>join</h1>');
});
test('registered compatibility redirects preserve GET behavior and deny other methods', async () => {
  const get = await call('/signup');
  assert.equal(get.status, 308);
  assert.equal(get.headers.location, '/join');
  assert.equal((await call('/signup', { method: 'POST' })).status, 405);
});
test('rewrites to an API route keep the destination query', async () => {
  assert.equal(JSON.parse((await call('/api/build-info')).text).query.probe, 'build-info');
});
test('unknown API names and traversal paths serve nothing', async () => {
  for (const url of ['/api/nope', '/../lib/x.js', '/%2e%2e%2flib%2fx.js', '/api/../server/index']) assert.equal((await call(url)).status, 404, url);
});
test('a filesystem-discovered but unregistered API handler is denied before invocation', async () => {
  delete globalThis.__unregisteredCapabilityInvoked;
  assert.equal((await call('/api/unregistered')).status, 404);
  assert.equal(globalThis.__unregisteredCapabilityInvoked, undefined);
});
test('an unregistered method is rejected before the existing handler runs', async () => {
  assert.equal((await call('/api/echo', { method: 'DELETE' })).status, 405);
});
test('odd paths get a clean answer, not a 500', async () => {
  assert.equal((await call('//')).status, 404);
  assert.equal((await call('//join')).status, 200);
  assert.equal((await call('/%00')).status, 404);
  assert.equal((await call('/join%00.html')).status, 404);
  const closed = { APP_ENV: 'preview' };
  for (const url of ['//', '/%00']) assert.equal((await call(url, { env: closed })).status, 503, url);
});
test('a throwing handler returns 500', async () => {
  assert.equal((await call('/api/boom')).status, 500);
});
test('a missing APP_ENV refuses API requests', async () => {
  const r = await call('/api/echo', { env: {} });
  assert.equal(r.status, 503); assert.match(r.text, /APP_ENV_INVALID/);
});
test('JSON bodies are parsed and bad JSON is rejected', async () => {
  const headers = { 'content-type': 'application/json' };
  assert.deepEqual(JSON.parse((await call('/api/echo', { method: 'POST', headers, body: '{"a":1}' })).text).body, { a: 1 });
  assert.equal((await call('/api/echo', { method: 'POST', headers, body: '{' })).status, 400);
  assert.equal((await call('/api/echo', { method: 'POST', headers, body: 'x'.repeat(1_100_000) })).status, 413);
});
test('a route that turns body parsing off receives the exact bytes', async () => {
  const body = '{ "a" :  1 }\n';
  assert.equal(JSON.parse((await call('/api/raw', { method: 'POST', headers: { 'content-type': 'application/json' }, body })).text).raw, body);
});
