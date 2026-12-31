import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const fields = ['Impact', 'Business basis', 'Existing capability and reuse', 'Acceptance evidence', 'Operational boundaries', 'Outstanding decisions'];
const normalize = body => String(body ?? '').replace(/\r\n/g, '\n').trim();
export const evidenceDigest = body => createHash('sha256').update(normalize(body)).digest('hex');
const bad = /^(?:TBD|TODO|N\/?A|none|pending|placeholder|\[.*\]|<.*>)\.?$/i;
export function evaluate(pr, expected = {}) {
  const body = normalize(pr.body);
  const digest = evidenceDigest(body);
  const failures = [];
  if (expected.head && pr.head?.sha !== expected.head) failures.push('Stale PR head; rerun on the current candidate');
  if (expected.bodyDigest && digest !== expected.bodyDigest) failures.push('Stale PR evidence; rerun after the evidence edit');
  if (expected.base && pr.base?.ref !== expected.base) failures.push('Unexpected base branch');
  const lines = body.split('\n');
  // Exactly one unambiguous line per required field. Template values cannot pass.
  for (const field of fields) {
    const prefix = field + ':';
    const matches = lines.filter(line => line.startsWith(prefix));
    const value = matches.length === 1 ? matches[0].slice(prefix.length).trim() : '';
    if (field === 'Impact') {
      if (!['changes-business', 'preserves-business', 'governance-only'].includes(value)) failures.push(field + ': invalid or missing classification');
    } else if (field === 'Outstanding decisions' && value === 'None (no new decision)') {
      continue;
    } else if (value.length < 24 || bad.test(value) || /\[replace|\[explain|\[cite|\[list|\[state/i.test(value)) {
      failures.push(field + ': provide substantive, specific evidence, not a placeholder');
    }
  }
  const basis = lines.find(l => l.startsWith('Business basis:')) ?? '';
  if (!/WFC-BP-002|WorkersFoodClub BizPlan|constitution\/|docs\/business-logic-v2\/|docs\/wfc-cons-003\/feature-disposition-register\.json/i.test(basis)) {
    failures.push('Business basis: identify a business-plan chapter or applicable binding/reconciled repository requirement');
  }
  return { ok: failures.length === 0, failures, digest };
}
async function run() {
  const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const number = event.pull_request?.number;
  const expectedHead = event.pull_request?.head?.sha;
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GH_TOKEN;
  if (!number || !expectedHead || !repo || !token) throw new Error('Missing pull request context; refusing to certify');
  const api = (process.env.GITHUB_API_URL ?? 'https://api.github.com') + '/repos/' + repo + '/pulls/' + number;
  const get = async url => {
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('GitHub returned HTTP ' + r.status + '; refusing to certify');
    return r.json();
  };
  const pr = await get(api);
  const result = evaluate(pr, { head: expectedHead, base: 'main', bodyDigest: evidenceDigest(event.pull_request.body) });
  console.log('Business conformity evidence SHA-256: ' + result.digest);
  for (const failure of result.failures) console.log('FAIL: ' + failure);
  if (!result.ok) process.exitCode = 1;
  else console.log('Business-plan evidence form and exact-head/body freshness passed. This check does not certify semantic conformity, independent review, or production readiness.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(err => { console.error(err.message); process.exitCode = 1; });
}
