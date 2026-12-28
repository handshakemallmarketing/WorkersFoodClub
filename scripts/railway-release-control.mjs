// Railway release control: the primitives the Production-access workflows need once Vercel is retired.
// It replaces, one for one, what those workflows did through the Vercel REST API and CLI:
//   durable variable write   -> variableUpsert (skipDeploys), then a NAME-ONLY readback
//   build and deploy         -> serviceInstanceDeployV2 with the exact commit SHA, then readback of the commit actually running
//   "prove fail-closed/open"  -> the same HTTP probes against the Railway-served origin
// Properties kept from the Vercel versions: the target (project, environment, service) is an exact allowlist taken from the workflow, never from an input;
// the candidate is an exact 40-hex SHA that must be read back as the running commit; any ambiguity is a failure; OFF is written before anything else;
// no secret or variable VALUE is ever printed. Nothing here runs unless a workflow or person calls it. It has been exercised only against a recorded transport.
const HEX40 = /^[0-9a-f]{40}$/;
export const ENDPOINT = 'https://backboard.railway.com/graphql/v2';
const fail = (code, detail = '') => Object.assign(new Error(code + (detail ? `: ${detail}` : '')), { code });

/** The only target a run may touch. Every field must match exactly; a run that cannot prove it is on this target stops before any write. */
export function pinTarget(env) {
  const t = { projectId: env.RAILWAY_PROJECT_ID, environmentId: env.RAILWAY_ENVIRONMENT_ID, serviceId: env.RAILWAY_SERVICE_ID, origin: env.PRODUCTION_BASE_URL };
  for (const [k, v] of Object.entries(t)) if (!v || /\s/.test(v)) throw fail('TARGET_INCOMPLETE', k);
  if (!/^https:\/\//.test(t.origin)) throw fail('TARGET_ORIGIN_NOT_HTTPS');
  if (/vercel\.app|vercel\.com/.test(t.origin)) throw fail('TARGET_IS_RETIRED_HOST');
  if (env.RAILWAY_FORBIDDEN_ENVIRONMENT_ID && env.RAILWAY_FORBIDDEN_ENVIRONMENT_ID === t.environmentId) throw fail('TARGET_ENVIRONMENT_FORBIDDEN');
  return Object.freeze(t);
}

export function client({ token, fetchImpl = fetch, endpoint = ENDPOINT }) {
  if (!token) throw fail('RAILWAY_TOKEN_MISSING');
  return async (query, variables) => {
    const r = await fetchImpl(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }) });
    const body = await r.json().catch(() => null);
    if (!r.ok || !body || body.errors) throw fail('RAILWAY_API_ERROR', `${r.status} ${(body?.errors || []).map((e) => e.message).join('; ').slice(0, 200)}`);
    return body.data;
  };
}

/** Writes one durable variable and proves it by NAME and by comparing the value in memory; the value is never logged. */
export async function setDurable(gql, target, name, value) {
  await gql('mutation($i: VariableUpsertInput!){ variableUpsert(input: $i) }', { i: { projectId: target.projectId, environmentId: target.environmentId, serviceId: target.serviceId, name, value, skipDeploys: true } });
  const data = await gql('query($p:String!,$e:String!,$s:String){ variables(projectId:$p, environmentId:$e, serviceId:$s) }', { p: target.projectId, e: target.environmentId, s: target.serviceId });
  if (!data?.variables || data.variables[name] !== value) throw fail('DURABLE_READBACK_MISMATCH', name);
  return { name, persisted: true };
}

/** Deploys exactly `sha`, then waits until the deployment that is running reports that same commit. Railway can deploy a branch tip instead of a pinned commit, so the readback is mandatory. */
export async function deployExact(gql, target, sha, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)), attempts = 60, intervalMs = 5000 } = {}) {
  if (!HEX40.test(String(sha || ''))) throw fail('CANDIDATE_SHA_NOT_EXACT');
  await gql('mutation($s:String!,$e:String!,$c:String){ serviceInstanceDeployV2(serviceId:$s, environmentId:$e, commitSha:$c) }', { s: target.serviceId, e: target.environmentId, c: sha });
  for (let i = 0; i < attempts; i++) {
    const d = await gql('query($i: DeploymentListInput!){ deployments(input:$i, first:1){ edges{ node{ id status meta } } } }', { i: { projectId: target.projectId, environmentId: target.environmentId, serviceId: target.serviceId } });
    const n = d?.deployments?.edges?.[0]?.node;
    if (n && n.status === 'SUCCESS') { if (n.meta?.commitHash !== sha) throw fail('RUNNING_COMMIT_MISMATCH', `expected ${sha.slice(0, 12)} got ${String(n.meta?.commitHash).slice(0, 12)}`); return { deploymentId: n.id, commit: sha }; }
    if (n && ['FAILED', 'CRASHED', 'REMOVED'].includes(n.status)) throw fail('DEPLOYMENT_FAILED', n.status);
    await sleep(intervalMs);
  }
  throw fail('DEPLOYMENT_NOT_CONFIRMED');
}

/** Polls the served origin until `check(status, body)` passes. Used for "fail-closed proven" and "enabled boundary proven". */
export async function probe(origin, path, check, { fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), attempts = 30, intervalMs = 2000 } = {}) {
  for (let i = 1; i <= attempts; i++) {
    try { const r = await fetchImpl(origin + path); const body = await r.text(); if (check(r.status, body)) return { attempt: i, status: r.status }; } catch { /* retry */ }
    await sleep(intervalMs);
  }
  throw fail('BOUNDARY_NOT_PROVEN', path);
}
const CLOSED = (s, b) => s === 503 && /PRODUCTION_APPLICATION_ACCESS_DISABLED/.test(b);

/** Emergency containment: durable OFF first, then redeploy the last known-good SHA (or the pinned one), then prove the boundary is closed. */
export async function contain({ gql, target, sha, fetchImpl, sleep, log = () => {} }) {
  await setDurable(gql, target, 'PRODUCTION_APPLICATION_ACCESS_ENABLED', 'false'); log('durable OFF persisted');
  if (sha) { await deployExact(gql, target, sha, { sleep }); log('exact candidate redeployed'); }
  const p = await probe(target.origin, '/api/member-orders', CLOSED, { fetchImpl, sleep }); log(`fail-closed proven on attempt ${p.attempt}`);
  return { contained: true };
}

/** Configuration preflight (replaces the RC3 `vercel pull`): checks that required variable NAMES exist on the target. Values are never read into output. */
export async function requireNames(gql, target, names) {
  const data = await gql('query($p:String!,$e:String!,$s:String){ variables(projectId:$p, environmentId:$e, serviceId:$s) }', { p: target.projectId, e: target.environmentId, s: target.serviceId });
  const have = data?.variables || {}; const missing = names.filter((n) => !have[n]);
  if (missing.length) throw fail('REQUIRED_NAMES_MISSING', missing.join(','));
  return { present: names.length };
}

/** Records, without any write, what a real run would do. */
export async function dryRun({ gql, target, sha }) {
  const data = await gql('query($p:String!,$e:String!,$s:String){ variables(projectId:$p, environmentId:$e, serviceId:$s) }', { p: target.projectId, e: target.environmentId, s: target.serviceId });
  return { target: { project: target.projectId, environment: target.environmentId, service: target.serviceId, origin: target.origin }, variableNames: Object.keys(data?.variables || {}).sort(), candidate: HEX40.test(String(sha || '')) ? sha : null, writes: 0 };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, ...rest] = process.argv.slice(2); const arg = (k) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
  try {
    const target = pinTarget(process.env); const gql = client({ token: process.env.RAILWAY_TOKEN }); const log = (m) => console.log(m);
    if (cmd === 'contain') await contain({ gql, target, sha: arg('sha'), log });
    else if (cmd === 'require-names') console.log(JSON.stringify(await requireNames(gql, target, (arg('names') || '').split(',').filter(Boolean))));
    else if (cmd === 'dry-run') console.log(JSON.stringify(await dryRun({ gql, target, sha: arg('sha') }), null, 2));
    else throw fail('UNKNOWN_COMMAND', cmd);
  } catch (e) { console.error(`FAILED ${e.code || ''} ${e.message}`.replace(/\s+/g, ' ')); process.exit(1); }
}
