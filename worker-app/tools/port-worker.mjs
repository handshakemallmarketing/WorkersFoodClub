#!/usr/bin/env node
// Reproducible port of the frozen Cloudflare Worker snapshot (source/cloudflare/worker.js) to the Node host in this folder.
// Usage: node tools/port-worker.mjs [--check]   (--check fails if worker.mjs is not exactly what this script would write)
// Every edit must match exactly once, and the snapshot hash must match PROVENANCE.md, so a stale or edited snapshot cannot be ported silently.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const SNAPSHOT_SHA256 = 'f67683ae2136f47c2791cff5e20f37d3745558dd8e5c0f66d11c68a7c053ee96';
const SOURCE_VERSION = '42 (7535c8dd-051e-4ac6-a5c1-c0facc63c36d)';

const PRIVACY_OLD = "<h3>Services we use</h3><p>The site runs on Cloudflare, which hosts the code, stores our database and item photos, sends our emails and runs the Turnstile spam check on the sign-up and forgot-password forms. Turnstile checks the browser and may process your network address. Cloudflare may process data outside Ghana.</p>";
// The "Services we use" paragraph describes THIS deployment's actual processing, computed from its own configuration when the application starts:
//   hosting     Railway when RAILWAY_ENVIRONMENT_ID is set (Railway injects it); otherwise a neutral statement (local or other host). This code never runs on Cloudflare,
//               so a Railway test deployment never says its code or database are on Cloudflare, whether or not production has moved.
//   Cloudflare  named only for what this deployment really uses: Turnstile when TURNSTILE_SITEKEY is configured; domain name service, traffic protection and
//               email only when PRIVACY_STATE=cutover (set in the approved cutover change, after the domain is behind Cloudflare and email is sent through it).
// Production today is the Cloudflare Worker, which has its own page; this text never describes it. Not yet reviewed by an operator or lawyer.
const PRIVACY_EXPR = [
  '(function () {',
  '  var e = process.env, cut = e.PRIVACY_STATE === "cutover", rw = !!e.RAILWAY_ENVIRONMENT_ID, ts = !!e.TURNSTILE_SITEKEY || cut;',
  '  var host = ""; try { host = new URL(e.S3_ENDPOINT || "").hostname; } catch (x) {}',
  '  var photos = !!e.S3_BUCKET, r2 = /(^|\\.)r2\\.cloudflarestorage\\.com$/.test(host), rwb = /(^|\\.)railway\\.app$/.test(host);',
  '  var t = rw ? "The site and its database run on Railway, which hosts the code and stores our data." : "The site and its database run on the server that operates this deployment.";',
  // photos: said from the deployment's own storage configuration, never assumed from the host
  '  t += photos ? " Item photos are stored in " + (r2 ? "Cloudflare R2 object storage" : rwb ? "a Railway storage bucket" : "an S3-compatible object storage bucket") + "." : " This deployment stores no item photos (no image storage is configured).";',
  '  if (cut) t += " Cloudflare provides our domain name service and traffic protection and sends our emails.";',
  '  if (ts) t += " Cloudflare Turnstile runs the spam check on the sign-up and forgot-password forms; it checks the browser and may process your network address.";',
  '  var who = []; if (rw) who.push("Railway"); if (ts || r2) who.push("Cloudflare");',
  '  if (who.length) t += " " + who.join(" and ") + " may process data outside Ghana.";',
  '  return t;',
  '})()',
].join(" ");
// The cookie list is the deployment's actual cookies: the club session, the visitor vote cookie, the separate staff cookie, and the shared-password cookie of a test copy.
const COOKIES_EXPR = [
  '(function () {',
  '  var t = "We use these cookies: <code>session</code> keeps you logged in (it is set when you sign in as a member), and <code>vid</code> remembers a visitor\\u2019s votes for one year.";',
  '  t += " Staff who enter the administration area also receive <code>emp_session</code>, a separate cookie that members and visitors never receive.";',
  '  if (process.env.SITE_PASSWORD) t += " This test copy also sets <code>wfc_site_gate</code>, which remembers the shared password for the test site.";',
  '  return t + " We do not use advertising or analytics cookies.";',
  '})()',
].join(" ");
const PRIVACY_NEW = `<h3>Services we use</h3><p>' + ${PRIVACY_EXPR} + '</p>`;

export const EDITS = [
  ["const ORIGIN = 'https://workersfoodclub.com';", "const ORIGIN = process.env.PUBLIC_ORIGIN || 'https://workersfoodclub.com';"],
  ["const TS_SITEKEY = '0x4AAAAAAG_ssqhS9WNPkPKe';", "const TS_SITEKEY = process.env.TURNSTILE_SITEKEY || '0x4AAAAAAG_ssqhS9WNPkPKe';\nconst TS_VERIFY_URL = process.env.TURNSTILE_VERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify';"],
  ["await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {method:'POST', body:fd})", "await fetch(TS_VERIFY_URL, {method:'POST', body:fd})"],
  ["String((request.cf && request.cf.country) || '')", "String((request.cf && request.cf.country) || request.headers.get('cf-ipcountry') || '')"],
  [PRIVACY_OLD, PRIVACY_NEW],
  // Reconciled with the implementation (review of PR 186): the audit actor, the cookie list, the sign-in and audit retention as the code actually performs it, and the date.
  ["Administrator actions, such as changing prices or roles, are recorded in an audit log with the administrator\\u2019s email address, and those entries are deleted after one year.",
   "Administrator actions, such as changing prices or roles, are recorded in an audit log with the administrator\\u2019s employee identifier, not their email address. Entries older than one year are deleted when the next administrator action is recorded."],
  ["<h3>Cookies</h3><p>We use only two cookies: <code>session</code> keeps you logged in, and <code>vid</code> remembers a visitor\\u2019s votes. We do not use advertising or analytics cookies.</p>", `<h3>Cookies</h3><p>' + ${COOKIES_EXPR} + '</p>`],
  ["Sign-in records are deleted after 90 days, or with your account.", "Sign-in records older than 90 days are deleted the next time anyone signs in successfully, or with your account."],
  ["Last updated 26 December 2026", "Last updated 28 December 2026"],
  // Club administration is employee authority passed in by the host per request (worker-app/employee-access.mjs); members are never administrators.
  ["u.email_verified,u.is_admin,u.pending_email", "u.email_verified,0 AS is_admin,u.pending_email"],
  ["email_verified,is_admin,disabled,created_at FROM users ORDER BY is_admin DESC", "email_verified,0 AS is_admin,disabled,created_at FROM users ORDER BY is_admin DESC"],
  ["const DUMMY_SALT = new Uint8Array(16);", "// Club administration is EMPLOYEE authority. The host (worker-app/employee-access.mjs) authenticates the employee session actually presented on this\n// request and passes the scopes it verified; this returns an actor for one exact scope, or null. A member session never reaches this.\nasync function adminFor(request, env, scope){ const h = request.headers.get('x-club-employee'); if (!h || !globalThis.__clubEmployee) return null; return (await globalThis.__clubEmployee(h, scope)) || null; }\nconst DUMMY_SALT = new Uint8Array(16);"],
  ["if (p === '/admin/members') { const u = await currentUser(request, env); if (u && u.is_admin) {", "if (p === '/admin/members') { const u = await adminFor(request, env, 'operator:support.manage'); if (u) {"],
  ["if (m) { const u = await currentUser(request, env); if (u && u.is_admin) { const tid = parseInt(m[1],10);", "if (m) { const u = await adminFor(request, env, 'operator:support.manage'); if (u) { const tid = parseInt(m[1],10);"],
  ["if (p === '/admin/events') { const u = await currentUser(request, env); if (u && u.is_admin) {", "if (p === '/admin/events') { const u = await adminFor(request, env, 'operator:broadcast.manage'); if (u) {"],
  ["if (p === '/admin/announcements') { const u = await currentUser(request, env); if (u && u.is_admin) {", "if (p === '/admin/announcements') { const u = await adminFor(request, env, 'operator:broadcast.manage'); if (u) {"],
  ["if (p === '/admin/sessions') { const u = await currentUser(request, env); if (u && u.is_admin) {", "if (p === '/admin/sessions') { const u = await adminFor(request, env, 'operator:support.manage'); if (u) {"],
  ["if (p === '/admin/audit') { const u = await currentUser(request, env); if (u && u.is_admin) {", "if (p === '/admin/audit') { const u = await adminFor(request, env, 'operator:support.manage'); if (u) {"],
  ["if (p === '/admin/items') { const u = await currentUser(request, env); if (u && u.is_admin) {", "if (p === '/admin/items') { const u = await adminFor(request, env, 'operator:catalog.manage'); if (u) {"],
  ["if (p === '/admin/items.csv') {\n      const u = await currentUser(request, env);\n      if (u && u.is_admin) {", "if (p === '/admin/items.csv') {\n      const u = await adminFor(request, env, 'operator:catalog.manage');\n      if (u) {"],
  ["const h = pricesPage(results, !!(u && u.is_admin), byVotes, !!u);", "const h = pricesPage(results, !!(await adminFor(request, env, 'operator:catalog.manage')), byVotes, !!u);"],
  ["if (!row || (!row.available && !(u && u.is_admin))) return nf();", "if (!row || (!row.available && !(await adminFor(request, env, 'operator:catalog.manage')))) return nf();"],
  ["if (p === '/api/items/image') {\n      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);", "if (p === '/api/items/image') {\n      const au = await adminFor(request, env, 'operator:catalog.manage'); if (!au) return J({error:'Forbidden'}, 403);"],
  ["if (p === '/api/events/save' || p === '/api/events/delete') {\n      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);", "if (p === '/api/events/save' || p === '/api/events/delete') {\n      const au = await adminFor(request, env, 'operator:broadcast.manage'); if (!au) return J({error:'Forbidden'}, 403);"],
  ["if (p === '/api/announcements/save' || p === '/api/announcements/delete') {\n      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);", "if (p === '/api/announcements/save' || p === '/api/announcements/delete') {\n      const au = await adminFor(request, env, 'operator:broadcast.manage'); if (!au) return J({error:'Forbidden'}, 403);"],
  ["if (p === '/api/sessions/revoke') {\n      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);", "if (p === '/api/sessions/revoke') {\n      const au = await adminFor(request, env, 'operator:support.manage'); if (!au) return J({error:'Forbidden'}, 403);"],
  ["if (p === '/api/members/disable') {\n      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);", "if (p === '/api/members/disable') {\n      const au = await adminFor(request, env, 'operator:support.manage'); if (!au) return J({error:'Forbidden'}, 403);"],
  ["if (p === '/api/items/import') {\n      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);", "if (p === '/api/items/import') {\n      const au = await adminFor(request, env, 'operator:catalog.manage'); if (!au) return J({error:'Forbidden'}, 403);"],
  ["if (p === '/api/items/save' || p === '/api/items/delete') {\n      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);", "if (p === '/api/items/save' || p === '/api/items/delete') {\n      const au = await adminFor(request, env, 'operator:catalog.manage'); if (!au) return J({error:'Forbidden'}, 403);"],
  ["if (p === '/api/members/role') {\n      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);", "if (p === '/api/members/role') {\n      const au = await adminFor(request, env, 'operator:support.manage'); if (!au) return J({error:'Forbidden'}, 403);\n      return J({error:'Roles are not managed here. Club administration comes from canonical employee authority.'}, 409);"],
  ["      if (want && t.is_admin) return J({error:'Remove admin from this member before disabling their account.'}, 400);", "      if (want && globalThis.__clubProtected && await globalThis.__clubProtected(tid, au)) return J({error:'This account belongs to an Owner or to the person making the request and cannot be disabled here.'}, 403);"],
  // One public experience: header and join links follow the single site map (docs/consolidation/ROUTE_MAP.md).
  ["<a href=\"/#how\">How it works</a><a href=\"/#status\">Where we are</a><a href=\"/#faq\">FAQ</a><a href=\"/#join\">Join</a><a class=\"pl\" href=\"/prices\">Price list</a><a id=\"authlink\" href=\"/login\">Log in</a>", "<a href=\"/#how\">How it works</a><a href=\"/#faq\">FAQ</a><a class=\"pl\" href=\"/prices\">Price list</a><a href=\"/join\">Join</a><a href=\"/employee\">Employee</a><a id=\"authlink\" href=\"/signin\">Member sign in</a>"],
  // One public experience: header and join links follow the single site map (docs/consolidation/ROUTE_MAP.md).
  ["New here? <a href=\"/#join\">Join the club</a>", "New here? <a href=\"/join\">Join the club</a>"],
  // One public experience: header and join links follow the single site map (docs/consolidation/ROUTE_MAP.md).
  ["h.replace('<a id=\"authlink\" href=\"/login\">Log in</a>'", "h.replace('<a id=\"authlink\" href=\"/signin\">Member sign in</a>'"],
  // One public experience: header and join links follow the single site map (docs/consolidation/ROUTE_MAP.md).
  // Honest price wording: benchmarks and sample items are illustrative, member prices are not promised, and no offer is open yet.
  ["The retail benchmark is the typical shop price. Member prices are shown to logged-in members only. <a href=\"/login\">Log in</a> or <a href=\"/#join\">register</a> to see them.", "The retail benchmark is an illustrative shop price, not a quote. These are sample items, not current offers, and no saving is guaranteed. <a href=\"/signin\">Member sign in</a> or <a href=\"/join\">apply to join</a>."],
  ["The retail benchmark is the price the member price is compared against.", "The retail benchmark is the price the member price is compared against. These are illustrative sample figures, not current offers, and no saving is guaranteed."],
];

export function port(source) {
  let out = source;
  for (const [a, b] of EDITS) {
    const n = out.split(a).length - 1;
    if (n !== 1) throw new Error(`port edit matched ${n} times (expected 1): ${a.slice(0, 60)}`);
    out = out.replace(a, () => b);
  }
  const header = `// Ported from the Cloudflare Worker "workersfoodclub", version ${SOURCE_VERSION}, by tools/port-worker.mjs. DO NOT EDIT BY HAND:\n// change source/cloudflare/worker.js (or tools/port-worker.mjs) and run \`node tools/port-worker.mjs\`.\n// Differences from the Worker: ORIGIN, the Turnstile site key and verify URL come from environment variables; login history falls back to the\n// cf-ipcountry header; the privacy text names Railway. Bindings env.DB / EMAIL / IMAGES / RL_* are provided by shim.mjs.\n`;
  return header + out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const src = readFileSync(here('../source/cloudflare/worker.js'), 'utf8');
  const hash = createHash('sha256').update(src.trim()).digest('hex');
  if (hash !== SNAPSHOT_SHA256) { console.error(`snapshot hash ${hash} does not match PROVENANCE.md; refusing to port`); process.exit(1); }
  const out = port(src);
  const target = here('../worker.mjs');
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== out) { console.error('worker.mjs is not the output of tools/port-worker.mjs'); process.exit(1); }
    console.log('worker.mjs matches the port of the snapshot');
  } else { writeFileSync(target, out); console.log(`wrote worker.mjs (${out.length} characters)`); }
}
