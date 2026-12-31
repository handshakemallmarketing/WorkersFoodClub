import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const fields = ['Impact', 'Business basis', 'Existing capability and reuse', 'Acceptance evidence', 'Operational boundaries', 'Outstanding decisions'];
const normalize = body => String(body ?? '').replace(/\r\n/g, '\n').trim();
export const evidenceDigest = body => createHash('sha256').update(normalize(body)).digest('hex');
const bad = /^(?:TBD|TODO|N\/?A|none|pending|placeholder|\[.*\]|<.*>)\.?$/i;
const approvedAssociations = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
export function evaluate(pr, reviews) {
  const body = normalize(pr.body);
  const digest = evidenceDigest(body);
  const failures = [];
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
  // A later substantive review from a reviewer supersedes that reviewer's prior decision.
  const decisions = new Map();
  for (const review of [...reviews].sort((a,b) => String(a.submitted_at ?? '').localeCompare(String(b.submitted_at ?? '')) || Number(a.id)-Number(b.id))) {
    if (['APPROVED','CHANGES_REQUESTED','DISMISSED'].includes(review.state) && review.user?.login) decisions.set(review.user.login.toLowerCase(), review);
  }
  const marker = 'WFC-BPC-APPROVED ' + digest;
  const approval = [...decisions.values()].find(r => r.state === 'APPROVED' &&
    r.user?.type === 'User' && r.user.login.toLowerCase() !== String(pr.user?.login ?? '').toLowerCase() &&
    approvedAssociations.has(r.author_association) && r.commit_id === pr.head?.sha &&
    normalize(r.body).split('\n').some(l => l.trim() === marker));
  if (!approval) failures.push('Independent human approval for exact head and current PR evidence digest is required');
  return { ok: failures.length === 0, failures, digest, reviewer: approval?.user.login ?? null, marker };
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
  if (pr.head.sha !== expectedHead || pr.base.ref !== 'main') throw new Error('Stale or wrong-base run; refusing to certify');
  const reviews = [];
  for (let page = 1; ; page++) {
    if (page > 100) throw new Error('Review pagination exceeds safety bound; refusing to certify');
    const batch = await get(api + '/reviews?per_page=100&page=' + page);
    if (!Array.isArray(batch)) throw new Error('Invalid review response');
    reviews.push(...batch);
    if (batch.length < 100) break;
  }
  const result = evaluate(pr, reviews);
  console.log('Business conformity evidence SHA-256: ' + result.digest);
  console.log('Required independent APPROVE review line: ' + result.marker);
  for (const failure of result.failures) console.log('FAIL: ' + failure);
  if (!result.ok) process.exitCode = 1;
  else console.log('Business-plan evidence and exact-head approval present. Human reviewer, not this script, verifies semantic conformity.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(err => { console.error(err.message); process.exitCode = 1; });
}
