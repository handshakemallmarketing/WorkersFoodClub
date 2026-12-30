// Railway release control: the primitives the Production-access workflows need now that Vercel is retired.
//
// Trust model
//  * The target is the committed file config/release-targets.json (a reviewed change), never an input or a variable. Environment variables may only REPEAT
//    the committed values; any difference is TARGET_MISMATCH. A null field means "not approved": every command refuses.
//  * Before any mutation the Railway API must confirm that the service and the environment belong to the approved project, and that the approved origin's
//    host is a domain of exactly that service in exactly that environment (verifyBinding). Missing, mismatched or ambiguous answers refuse.
//  * A deployment is proven only by correlation: the deployment id returned for THIS request, not new before the request, belonging to this service and
//    environment, SUCCESS, carrying the requested commit; and the served /api/build-info must report the same commit (and the same deployment id when it reports one).
//    An unrelated "latest SUCCESS" deployment, a branch-tip deployment, or a stale one proves nothing.
//  * Containment is "effective" only when the running application is observed failing closed. Persisting OFF with skipDeploys changes nothing in a running
//    process, so contain() always redeploys the exact running commit (or the named one) and then probes. Anything short of that is reported as such, with evidence.
//  * Nothing here can turn access ON: the only variable write is the literal 'false'. No secret or variable value is printed.
// Written against Railway's public GraphQL API and exercised only against recorded fakes: the first real use must be the read-only `dry-run`, which also
// proves the binding queries against the live schema.
import { readFileSync } from 'node:fs';
const HEX40 = /^[0-9a-f]{40}$/;
export const ENDPOINT = 'https://backboard.railway.com/graphql/v2';
export const TERMINAL_BAD = ['FAILED', 'CRASHED', 'REMOVED', 'SKIPPED', 'CANCELLED'];
const fail = (code, detail = '', evidence) => Object.assign(new Error(code + (detail ? `: ${detail}` : '')), { code, evidence });

const TARGETS = JSON.parse(readFileSync(new URL('../config/release-targets.json', import.meta.url), 'utf8'));

/** The approved target, from the committed file only. `env` may repeat its values (workflow variables) and must then equal them. */
export function pinTarget(env = {}, { name = 'production', targets = TARGETS } = {}) {
  const pin = targets[name]; if (!pin || name.startsWith('_')) throw fail('TARGET_UNKNOWN', name);
  for (const k of ['projectId', 'environmentId', 'serviceId', 'origin']) if (!pin[k] || /\s/.test(pin[k])) throw fail('TARGET_NOT_APPROVED', k);
  if (!/^https:\/\/[^/\s]+$/.test(pin.origin)) throw fail('TARGET_ORIGIN_INVALID');
  if (/vercel\.(app|com)/.test(pin.origin)) throw fail('TARGET_IS_RETIRED_HOST');
  const claimed = { projectId: env.RAILWAY_PROJECT_ID, environmentId: env.RAILWAY_ENVIRONMENT_ID, serviceId: env.RAILWAY_SERVICE_ID, origin: env.PRODUCTION_BASE_URL };
  for (const [k, v] of Object.entries(claimed)) if (v !== undefined && v !== '' && v.replace(/\/$/, '') !== pin[k]) throw fail('TARGET_MISMATCH', k);
  if (env.RAILWAY_FORBIDDEN_ENVIRONMENT_ID && env.RAILWAY_FORBIDDEN_ENVIRONMENT_ID === pin.environmentId) throw fail('TARGET_ENVIRONMENT_FORBIDDEN');
  return Object.freeze({ name, ...pin });
}

export function client({ token, fetchImpl = fetch, endpoint = ENDPOINT }) {
  if (!token) throw fail('RAILWAY_TOKEN_MISSING');
  return async (query, variables) => {
    const r = await fetchImpl(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(20000) });
    const body = await r.json().catch(() => null);
    if (!r.ok || !body || body.errors) throw fail('RAILWAY_API_ERROR', `${r.status} ${(body?.errors || []).map((e) => e.message).join('; ').slice(0, 200)}`);
    return body.data;
  };
}

/** Read-only. Proves that service and environment belong to the approved project, and that the origin is a domain of that service in that environment. */
export async function verifyBinding(gql, target) {
  const env = (await gql('query($i:String!){ environment(id:$i){ id projectId } }', { i: target.environmentId }))?.environment;
  if (!env || env.id !== target.environmentId || env.projectId !== target.projectId) throw fail('BINDING_ENVIRONMENT_NOT_IN_PROJECT');
  const svc = (await gql('query($i:String!){ service(id:$i){ id projectId } }', { i: target.serviceId }))?.service;
  if (!svc || svc.id !== target.serviceId || svc.projectId !== target.projectId) throw fail('BINDING_SERVICE_NOT_IN_PROJECT');
  const d = (await gql('query($p:String!,$e:String!,$s:String!){ domains(projectId:$p, environmentId:$e, serviceId:$s){ serviceDomains{ domain } customDomains{ domain } } }', { p: target.projectId, e: target.environmentId, s: target.serviceId }))?.domains;
  const host = new URL(target.origin).hostname;
  const all = [...(d?.serviceDomains || []), ...(d?.customDomains || [])].map((x) => String(x.domain).toLowerCase());
  const matches = all.filter((x) => x === host.toLowerCase());
  if (matches.length === 0) throw fail('BINDING_ORIGIN_NOT_A_DOMAIN_OF_SERVICE', host);
  if (matches.length > 1) throw fail('BINDING_ORIGIN_AMBIGUOUS', host);
  return { verified: true, domains: all.length };
}

/** Writes the one durable variable this tool may write ('false' only) and proves it by readback. The value is never logged. */
export async function setDurable(gql, target, name, value) {
  await gql('mutation($i: VariableUpsertInput!){ variableUpsert(input: $i) }', { i: { projectId: target.projectId, environmentId: target.environmentId, serviceId: target.serviceId, name, value, skipDeploys: true } });
  const data = await gql('query($p:String!,$e:String!,$s:String){ variables(projectId:$p, environmentId:$e, serviceId:$s) }', { p: target.projectId, e: target.environmentId, s: target.serviceId });
  if (!data?.variables || data.variables[name] !== value) throw fail('DURABLE_READBACK_MISMATCH', name);
  return { name, persisted: true };
}

const listIds = async (gql, target) => new Set(((await gql('query($i: DeploymentListInput!){ deployments(input:$i, first:20){ edges{ node{ id status createdAt meta } } } }', { i: { projectId: target.projectId, environmentId: target.environmentId, serviceId: target.serviceId } }))?.deployments?.edges || []).map((e) => e.node.id));

/** The commit of the currently running (latest SUCCESS) deployment, used only to choose WHAT to redeploy; it is never accepted as proof of anything. */
export async function runningCommit(gql, target) {
  const edges = (await gql('query($i: DeploymentListInput!){ deployments(input:$i, first:20){ edges{ node{ id status createdAt meta } } } }', { i: { projectId: target.projectId, environmentId: target.environmentId, serviceId: target.serviceId } }))?.deployments?.edges || [];
  const ok = edges.map((e) => e.node).filter((n) => n.status === 'SUCCESS' && HEX40.test(n.meta?.commitHash || '')).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  if (!ok.length) throw fail('NO_RUNNING_COMMIT_FOUND');
  return ok[0].meta.commitHash;
}

/** Served identity: /api/build-info must name the requested commit (and the correlated deployment id when it reports one). */
export async function verifyServed(target, sha, deploymentId, { fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), attempts = 30, intervalMs = 3000, cookie } = {}) {
  let last = 'no answer';
  for (let i = 1; i <= attempts; i++) {
    try {
      const r = await fetchImpl(target.origin + '/api/build-info', { headers: cookie ? { cookie } : {}, redirect: 'error' }); const info = r.ok ? await r.json() : null;
      if (info && info.commitSha === sha && (!info.deploymentId || info.deploymentId === deploymentId)) return { attempt: i, commitSha: info.commitSha, deploymentId: info.deploymentId ?? null };
      last = info ? `serving ${String(info.commitSha).slice(0, 12)}${info.deploymentId ? ' / ' + String(info.deploymentId).slice(0, 8) : ''}` : `HTTP ${r.status}`;
    } catch (e) { last = e.message; }
    await sleep(intervalMs);
  }
  throw fail('SERVED_IDENTITY_NOT_CONFIRMED', last);
}

/** Deploys exactly `sha` and proves THAT deployment: correlated id, right service and environment, SUCCESS, right commit, then the served build identity. */
export async function deployExact(gql, target, sha, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)), attempts = 60, intervalMs = 5000, fetchImpl, now = () => Date.now(), serve = {} } = {}) {
  if (!HEX40.test(String(sha || ''))) throw fail('CANDIDATE_SHA_NOT_EXACT');
  const before = await listIds(gql, target); const requestedAt = now();
  const res = await gql('mutation($s:String!,$e:String!,$c:String){ serviceInstanceDeployV2(serviceId:$s, environmentId:$e, commitSha:$c) }', { s: target.serviceId, e: target.environmentId, c: sha });
  let id = typeof res?.serviceInstanceDeployV2 === 'string' ? res.serviceInstanceDeployV2 : null;
  if (id && before.has(id)) throw fail('DEPLOYMENT_ID_NOT_NEW', id.slice(0, 8));
  for (let i = 0; i < attempts; i++) {
    if (!id) {   // the API did not return an id: accept only a deployment that did not exist before the request, created after it
      const edges = (await gql('query($i: DeploymentListInput!){ deployments(input:$i, first:20){ edges{ node{ id status createdAt meta } } } }', { i: { projectId: target.projectId, environmentId: target.environmentId, serviceId: target.serviceId } }))?.deployments?.edges || [];
      const fresh = edges.map((e) => e.node).filter((n) => !before.has(n.id) && Date.parse(n.createdAt) >= requestedAt - 1000);
      if (fresh.length > 1) throw fail('DEPLOYMENT_CORRELATION_AMBIGUOUS', fresh.length + ' new deployments');
      if (fresh.length === 1) id = fresh[0].id;
    }
    const n = id ? (await gql('query($i:String!){ deployment(id:$i){ id status createdAt meta projectId environmentId serviceId } }', { i: id }))?.deployment : null;
    if (n) {
      if (n.id !== id || n.serviceId !== target.serviceId || n.environmentId !== target.environmentId || (n.projectId && n.projectId !== target.projectId)) throw fail('DEPLOYMENT_NOT_OF_TARGET');
      if (TERMINAL_BAD.includes(n.status)) throw fail('DEPLOYMENT_FAILED', n.status);
      if (n.status === 'SUCCESS') {
        if (n.meta?.commitHash !== sha) throw fail('RUNNING_COMMIT_MISMATCH', `expected ${sha.slice(0, 12)} got ${String(n.meta?.commitHash).slice(0, 12)}`);
        const served = await verifyServed(target, sha, n.id, { fetchImpl, sleep, ...serve });
        return { deploymentId: n.id, commit: sha, served };
      }
    }   // not visible yet or still building: keep waiting
    await sleep(intervalMs);
  }
  throw fail('DEPLOYMENT_NOT_CONFIRMED', id ? `deployment ${id.slice(0, 8)} did not reach SUCCESS in time` : 'no new deployment became visible');
}

/** Polls the served origin until `check(status, body)` passes. */
export async function probe(origin, path, check, { fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), attempts = 30, intervalMs = 2000 } = {}) {
  for (let i = 1; i <= attempts; i++) {
    try { const r = await fetchImpl(origin + path); const body = await r.text(); if (check(r.status, body)) return { attempt: i, status: r.status }; } catch { /* retry */ }
    await sleep(intervalMs);
  }
  throw fail('BOUNDARY_NOT_PROVEN', path);
}
const CLOSED = (s, b) => s === 503 && /PRODUCTION_APPLICATION_ACCESS_DISABLED/.test(b);

/**
 * Containment. Order: binding proof (read-only), durable OFF, redeploy of the exact running (or named) commit so the process re-reads its variables, served-identity
 * proof, fail-closed probe. `effective` is true only when the probe saw the closed boundary on the redeployed, identity-checked process. Any failure throws an error
 * carrying `.evidence` (what was done and what was not), and every step is safe to repeat.
 */
export async function contain({ gql, target, sha, fetchImpl, sleep, log = () => {}, now = () => new Date().toISOString(), serve, attempts, probeAttempts }) {
  const evidence = []; const step = (name, detail = {}) => { evidence.push({ at: now(), step: name, ...detail }); log(`${name}`); };
  try {
    await verifyBinding(gql, target); step('binding verified', { project: target.projectId, environment: target.environmentId, service: target.serviceId, origin: target.origin });
    await setDurable(gql, target, 'PRODUCTION_APPLICATION_ACCESS_ENABLED', 'false'); step('durable OFF persisted (a running process is NOT yet affected)');
    const commit = sha || await runningCommit(gql, target); step('redeploying', { commit, chosenFrom: sha ? 'input' : 'running deployment' });
    const dep = await deployExact(gql, target, commit, { sleep, fetchImpl, attempts, serve }); step('redeployed and served identity confirmed', { deploymentId: dep.deploymentId, commit: dep.commit });
    const p = await probe(target.origin, '/api/member-orders', CLOSED, { fetchImpl, sleep, attempts: probeAttempts }); step('fail-closed observed on the redeployed process', { attempt: p.attempt });
    return { effective: true, evidence };
  } catch (e) {
    const err = fail('CONTAINMENT_NOT_EFFECTIVE', `${e.code || e.message}`.replace(/\s+/g, ' '), evidence);
    err.cause = e; err.persistedOff = evidence.some((x) => x.step.startsWith('durable OFF')); throw err;
  }
}

// The identity variables production sign-in cannot work without (the OIDC verifier reads exactly these). They are part of the code, so a caller (a workflow variable, a command
// line) can add requirements but can never omit these, and an empty or missing list cannot turn the preflight into a vacuous success.
export const BASELINE_IDENTITY_NAMES = Object.freeze(['OIDC_AUDIENCE', 'OIDC_ISSUER', 'OIDC_JWKS_URI']);
const VARIABLE_NAME = /^[A-Z][A-Z0-9_]{0,127}$/;   // the convention of every variable this repository reads
/** Parses the configured list (a comma/newline separated string or an array) into the sorted, de-duplicated set to require: the baseline plus the configured names. Fails closed. */
export function parseRequiredNames(raw) {
  if (raw === undefined || raw === null) throw fail('REQUIRED_NAMES_NOT_CONFIGURED');
  const entries = (Array.isArray(raw) ? raw : String(raw).split(/[,\n]/)).map((x) => (typeof x === 'string' ? x.trim() : x));
  if (entries.every((x) => x === '')) throw fail('REQUIRED_NAMES_EMPTY');
  // an offending entry is never echoed: a value pasted into the wrong field must not reach a log
  const bad = entries.filter((x) => typeof x !== 'string' || !VARIABLE_NAME.test(x)).length;
  if (bad) throw fail('REQUIRED_NAMES_MALFORMED', `${bad} of ${entries.length} entries are not variable names (upper-case letters, digits, underscore; no empty entries)`);
  return [...new Set([...BASELINE_IDENTITY_NAMES, ...entries])].sort();
}

/** Configuration preflight (read-only): the baseline plus the configured variable NAMES exist, non-empty, on the verified target. Only names are reported; values are never output. */
export async function requireNames(gql, target, configured) {
  const names = parseRequiredNames(configured);   // before any API call: a bad configuration is refused without touching Railway
  await verifyBinding(gql, target);
  const data = await gql('query($p:String!,$e:String!,$s:String){ variables(projectId:$p, environmentId:$e, serviceId:$s) }', { p: target.projectId, e: target.environmentId, s: target.serviceId });
  const have = data?.variables || {}; const missing = names.filter((n) => !have[n]);
  if (missing.length) throw fail('REQUIRED_NAMES_MISSING', missing.join(','));
  return { present: names.length, names };
}

/** No write. Proves the binding and reports what a real run would touch. */
export async function dryRun({ gql, target, sha }) {
  const binding = await verifyBinding(gql, target);
  const data = await gql('query($p:String!,$e:String!,$s:String){ variables(projectId:$p, environmentId:$e, serviceId:$s) }', { p: target.projectId, e: target.environmentId, s: target.serviceId });
  return { target: { name: target.name, project: target.projectId, environment: target.environmentId, service: target.serviceId, origin: target.origin }, binding, variableNames: Object.keys(data?.variables || {}).sort(), candidate: HEX40.test(String(sha || '')) ? sha : null, writes: 0 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...rest] = process.argv.slice(2); const arg = (k) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
  const sha = arg('sha') || process.env.CANDIDATE_SHA || undefined;   // a workflow passes the input through the environment, never into the command line
  try {
    if (sha && !HEX40.test(sha)) throw fail('CANDIDATE_SHA_NOT_EXACT');
    const target = pinTarget(process.env, { name: arg('target') || 'production' }); const gql = client({ token: process.env.RAILWAY_TOKEN }); const log = (m) => console.log(m);
    if (cmd === 'contain') { const r = await contain({ gql, target, sha, log }); console.log(JSON.stringify(r, null, 1)); }
    else if (cmd === 'require-names') console.log(JSON.stringify(await requireNames(gql, target, arg('names') ?? process.env.REQUIRED_NAMES)));
    else if (cmd === 'dry-run') console.log(JSON.stringify(await dryRun({ gql, target, sha }), null, 2));
    else throw fail('UNKNOWN_COMMAND', cmd);
  } catch (e) {
    console.error(`FAILED ${e.code || ''} ${e.message}`.replace(/\s+/g, ' '));
    if (e.evidence) console.error('EVIDENCE ' + JSON.stringify({ persistedOff: !!e.persistedOff, steps: e.evidence }));
    process.exit(1);
  }
}
