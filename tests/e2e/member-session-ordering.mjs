// Response ordering and request budgets of the member session lifecycle (hosted request 9, section 12a), through the real browser wiring.
// Every scenario controls WHICH response arrives WHEN by holding the real server answer at the browser's network layer; nothing waits on a sleep or a widened assertion timeout.
// Deadlines are derived from the page's own declared budget (window.FoodClubAuth.budget): one bounded request, or the documented end-retry schedule, plus scheduling slack.
// Synthetic members, preview-provider challenge (MEMBER_AUTH_PREVIEW_* test code, NOT a real identity provider), no message sent, no payment.
//
// TRACE=1 prints the timestamped event trace of every scenario (browser events, requests with redacted correlation ids, page state, database state); a failing scenario always prints it.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const { chromium } = createRequire(import.meta.url)('playwright');
const { startHarness } = await import('../node/club-harness.mjs');
process.env.PREVIEW_API_AUTH_SECRET = 'p'.repeat(48);
process.env.MEMBER_AUTH_PREVIEW_EXPOSE_CODE = 'true'; process.env.MEMBER_AUTH_PREVIEW_FIXED_OTP = '123456';
const h = await startHarness({ employeeMode: 'canonical', appEnv: 'preview', selfOrigin: true });
const GATE = 'rehearsal-pw', numberOf = (n) => '30000000000' + n, mid = (n) => 'm' + n;
for (const n of [1, 2, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) await h.membership(n);
for (const n of [1, 2, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) await h.db.query(`UPDATE membership_application SET phone=$2 WHERE resulting_membership_id=$1`, ['m' + n, '+2335550' + String(n).padStart(4, '0')]);
const nameOf = (n) => new RegExp(`Person ${n}\\b`);
const TRACE = Boolean(process.env.TRACE);
// ONLY for showing the behaviour of a page that predates the declared budget (the fail-before run in the review record): the numbers the old page used implicitly.
const LEGACY_BUDGET = process.env.LEGACY_BUDGET ? JSON.parse(process.env.LEGACY_BUDGET) : null;

const browser = await chromium.launch();
const clock0 = Date.now(); let trace = []; let seq = 0;
const note = (who, event, extra = '') => { const line = `${String(Date.now() - clock0).padStart(7)}ms  ${who.padEnd(5)} ${event.padEnd(22)} ${extra}`; trace.push(line); if (TRACE) console.log(line); };
// a redacted correlation id: a counter plus a short digest of method, path and counter; no credential, member number or cookie value is ever written
const corr = new WeakMap(); const cid = (r) => { if (!corr.has(r)) { seq += 1; corr.set(r, 'c' + String(seq).padStart(3, '0') + '-' + createHash('sha256').update(r.method() + new URL(r.url()).pathname + seq).digest('hex').slice(0, 6)); } return corr.get(r); };
const short = (v) => createHash('sha256').update(String(v)).digest('hex').slice(0, 6);

const open = async (label, { clock = false } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.request.post(h.base + '/_site-gate', { form: { password: GATE }, maxRedirects: 0 }).catch(() => {});
  return tab(ctx, label, { clock });
};
const tab = async (ctx, label, { clock = false } = {}) => {
  const page = await ctx.newPage(); const log = { requests: [], ends: [] };
  // page state changes, reported by the page itself with its own clock
  await page.exposeFunction('__note', (k, v) => note(label, 'page.' + k, String(v)));
  await page.addInitScript(() => { const watch = () => { const b = document.body; if (!b) return void requestAnimationFrame(watch); let last = {}; const read = () => { for (const k of ['clubSession', 'identityChange', 'sessionEnd', 'authState']) { const v = b.dataset[k]; if (last[k] !== v) { last[k] = v; window.__note(k, v === undefined ? '(unset)' : v); } } }; new MutationObserver(read).observe(b, { attributes: true }); read(); }; watch(); });
  page.on('request', (r) => { const path = new URL(r.url()).pathname; if (!path.startsWith('/api/')) return; const bearer = /^Bearer wfc_/.test(r.headers().authorization || ''); log.requests.push({ method: r.method(), path, bearer }); note(label, 'request', `${cid(r)} ${r.method()} ${path}${bearer ? ' [bearer]' : ''}`); });
  page.on('response', (r) => { const req = r.request(), path = new URL(r.url()).pathname; if (!path.startsWith('/api/')) return; if (req.method() === 'POST' && path === '/api/club-session-end') log.ends.push(r.status()); note(label, 'response', `${cid(req)} ${r.status()} ${path}`); });
  page.on('requestfailed', (r) => { const path = new URL(r.url()).pathname; if (!path.startsWith('/api/')) return; if (path === '/api/club-session-end') log.ends.push('failed'); note(label, 'requestfailed', `${cid(r)} ${path} ${r.failure()?.errorText || ''}`); });
  if (clock) await page.clock.install();
  return { ctx, page, log, label };
};
const gate = () => { let release; const wait = new Promise((r) => { release = r; }); return { wait, release }; };
const clubState = (p) => p.page.evaluate(() => document.body.dataset.clubSession);
const budgetOf = async (p) => (await p.page.evaluate(() => window.FoodClubAuth?.budget ?? null)) || LEGACY_BUDGET || assert.fail('the page does not declare its request budget (window.FoodClubAuth.budget)');
const meOf = (p) => p.page.evaluate(async () => { const j = await (await fetch('/api/me', { cache: 'no-store' })).json(); return j.user ? JSON.stringify(j.user) : null; });
const newest = async (n) => (await h.db.query(`SELECT session_id, state FROM member_session WHERE membership_id=$1 ORDER BY created_at DESC NULLS LAST LIMIT 1`, [mid(n)])).rows[0];
const dbNote = async (why, ...ns) => { const parts = []; for (const n of ns) { const r = await newest(n); parts.push(`m${n}:${r ? r.state + '#' + short(r.session_id) : 'none'}`); } note('db', why, parts.join(' ')); };

async function previewCode(page) { const t = await page.locator('#auth-modal-body code').innerText(); const m = /(\d{6})/.exec(t); assert.ok(m, 'preview code shown'); return m[1]; }
async function signIn(p, n) { const { page } = p;
  await page.goto(h.base + '/signin'); await page.locator('.choice a.btn[href="/app#signin"]').click(); await page.waitForURL('**/app#signin');
  await page.locator('#auth-modal').waitFor({ state: 'visible' });
  await page.getByPlaceholder('Member Number').fill(numberOf(n)); await page.getByRole('button', { name: 'Send phone verification code' }).click();
  await page.getByPlaceholder('6-digit code').fill(await previewCode(page)); await page.getByRole('button', { name: 'Verify and sign in' }).click(); }
async function signInOnApp(p, n, { navigate = true } = {}) { const { page } = p; if (navigate) await page.goto(h.base + '/app'); await page.locator('#auth-chip').click(); await page.locator('#auth-modal').waitFor({ state: 'visible' });
  // a tab that sees the other tab's club cookie offers 'Verify to place orders' first (switching accounts is an explicit sign-in); a tab that sees none shows the member form
  const again = page.getByRole('button', { name: 'Verify to place orders' }), form = page.getByPlaceholder('Member Number'); await again.or(form).first().waitFor(); if (await again.count()) await again.click();
  await page.getByPlaceholder('Member Number').fill(numberOf(n)); await page.getByRole('button', { name: 'Send phone verification code' }).click();
  await page.getByPlaceholder('6-digit code').fill(await previewCode(page)); await page.getByRole('button', { name: 'Verify and sign in' }).click(); }
const established = (p) => p.page.waitForFunction(() => document.body.dataset.clubSession === 'ok');

// Holds the REAL server answer to the next POST of `path` until the gate opens: the server has already processed the request (and its cookie is already in the jar), only the browser's view is delayed.
const holdNext = async (p, path, g, { times = 1 } = {}) => { const held = []; let left = times;
  await p.page.route('**' + path, async (route) => { if (route.request().method() !== 'POST' || left <= 0) return route.continue(); left -= 1;
    const real = await route.fetch().catch(() => null); if (!real) return; held.push(cid(route.request())); note(p.label, 'held', `${cid(route.request())} ${path} (server answered ${real.status()})`); await g.wait; note(p.label, 'released', `${cid(route.request())} ${path}`); return route.fulfill({ response: real }).catch(() => {}); });
  return held; };
// Never answers: the request reaches the server (or not) and the browser sees nothing until the page gives up. Counted, so a test can say how many attempts were made.
const blackhole = async (p, path) => { const seen = { n: 0 }; await p.page.route('**' + path, async (route) => { if (route.request().method() !== 'POST') return route.continue(); seen.n += 1; note(p.label, 'blackholed', `${cid(route.request())} ${path} attempt ${seen.n}`); await new Promise(() => {}); }); return seen; };
const waitHeld = async (held, n) => { const t0 = Date.now(); while (held.length < n) { assert.ok(Date.now() - t0 < 20000, 'the held request reached the server'); await new Promise((r) => setTimeout(r, 25)); } };
// a page-side wait on a state the PAGE reports, with a deadline derived from its declared budget; a missed deadline reports what the page said
const until = async (p, pred, arg, deadline, why) => { try { await p.page.waitForFunction(pred, arg, { timeout: deadline, polling: 'raf' }); } catch { assert.fail(`${why}: not reached within ${deadline} ms; page state ${JSON.stringify(await p.page.evaluate(() => ({ ...document.body.dataset })))}`); } };
// advances the page's fake clock in steps until a state is reached, yielding to the network stack between steps; the deadline is in FAKE milliseconds, so nothing sleeps
const runClockUntil = async (p, pred, arg, fakeDeadline, step, why) => { let spent = 0;
  for (;;) { if (await p.page.evaluate(pred, arg)) return spent; if (spent >= fakeDeadline) assert.fail(`${why}: not reached within ${fakeDeadline} ms of page time; page state ${JSON.stringify(await p.page.evaluate(() => ({ ...document.body.dataset })))}`);
    await p.page.clock.runFor(step); spent += step; await p.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); } };

const scenarios = []; const scenario = (name, fn) => scenarios.push([name, fn]);
let completed = 0; const ok = (m) => { completed += 1; console.log('ok - ' + m); };

// The browser holds ONE club cookie per profile, and the last response to apply its Set-Cookie wins. Two tabs signing in therefore have two legal outcomes, and which one occurs depends only on
// the order in which the two cookie writes reach the browser. Section 12a of member-session-browser asserted one of them; hosted request 9 produced the other. Both are pinned here.
// A. tab 2 is established first, then tab 1's held answer is released. Whether the browser applies that response's Set-Cookie after tab 2's own is the browser's order of cookie writes, and both results were
// observed from this one ordering; the product must handle either. Exactly one tab stops, the other stays, and the server agrees with the survivor.
scenario('12a ordering A: the newer tab is established, then the older tab\'s held answer arrives: one tab stops, the server agrees with the other', async () => {
  const t1 = await open('tab1'); const g = gate(); const held = await holdNext(t1, '/api/club-session', g);
  await signIn(t1, 1); await waitHeld(held, 1); assert.equal(await clubState(t1), 'pending');
  const t2 = await tab(t1.ctx, 'tab2'); await signInOnApp(t2, 5); await established(t2); await dbNote('tab2 established', 1, 5);
  const budget = await budgetOf(t1); g.release();
  const stopped = await Promise.race([t1, t2].map((t) => t.page.waitForFunction(() => document.body.dataset.identityChange === 'other', null, { timeout: budget.requestTimeoutMs + budget.slackMs * 2, polling: 'raf' }).then(() => t)))
    .catch(async () => assert.fail('A: neither tab reported the identity change; ' + JSON.stringify([await t1.page.evaluate(() => ({ ...document.body.dataset })), await t2.page.evaluate(() => ({ ...document.body.dataset }))])));
  const kept = stopped === t1 ? t2 : t1, keptN = stopped === t1 ? 5 : 1, stoppedN = stopped === t1 ? 1 : 5; note('test', 'outcome', `tab ${stopped.label} stopped; member ${keptN} survives`);
  await established(kept); assert.equal(await clubState(stopped), 'none'); assert.equal(await stopped.page.evaluate(() => window.FoodClubAuth.hasToken), false, 'A: the stopped tab holds no credential');
  assert.match(await meOf(kept), nameOf(keptN)); assert.doesNotMatch(await meOf(kept), nameOf(stoppedN));
  await until(stopped, () => document.body.dataset.sessionEnd === 'done', null, budget.endBudgetMs, 'A: the stopped tab ended its own session');
  await dbNote('final', 1, 5); assert.equal((await newest(stoppedN)).state, 'REVOKED'); assert.equal((await newest(keptN)).state, 'ACTIVE'); await t1.ctx.close();
});

// A2. tab 1's answer is applied first and tab 1 is established; tab 2 signs in afterwards. Member 5 survives, so it is tab 1 that must stop.
scenario('12a outcome 2: the newer tab\'s cookie is applied last, so the older tab stops', async () => {
  const t1 = await open('tab1'); const g = gate(); const held = await holdNext(t1, '/api/club-session', g);
  await signIn(t1, 1); await waitHeld(held, 1); const budget = await budgetOf(t1); g.release(); await established(t1);
  const t2 = await tab(t1.ctx, 'tab2'); await signInOnApp(t2, 5); await established(t2); await dbNote('tab2 established', 1, 5);
  await until(t1, () => document.body.dataset.identityChange === 'other', null, budget.requestTimeoutMs + budget.slackMs, 'A2: the older tab reports the identity change');
  assert.equal(await clubState(t1), 'none'); assert.equal(await t1.page.evaluate(() => window.FoodClubAuth.hasToken), false); assert.equal(await clubState(t2), 'ok'); assert.match(await meOf(t2), nameOf(5)); assert.doesNotMatch(await meOf(t2), nameOf(1));
  await until(t1, () => document.body.dataset.sessionEnd === 'done', null, budget.endBudgetMs, 'A2: the old session ended');
  await dbNote('final', 1, 5); assert.equal((await newest(1)).state, 'REVOKED'); assert.equal((await newest(5)).state, 'ACTIVE'); await t1.ctx.close();
});

// B. the race behind hosted request 9: tab 1's identity CHECK is answered by the server while the cookie is still member 1's, but the answer is delayed; tab 2 then signs in as member 5
// and announces it while tab 1 is still pending. When tab 1's answer finally arrives it must not settle as member 1 unchecked.
scenario('12a ordering B: the change is announced while the older tab is still verifying', async () => {
  const t1 = await open('tab1'); const g = gate(); const held = await holdNext(t1, '/api/club-session-check', g);
  await signIn(t1, 1); await waitHeld(held, 1); assert.equal(await clubState(t1), 'pending', 'B: tab 1 is verifying (its check was evaluated against cookie 1)'); await dbNote('check evaluated', 1, 5);
  const t2 = await tab(t1.ctx, 'tab2'); await signInOnApp(t2, 5); await established(t2); await dbNote('tab2 established', 1, 5);
  assert.equal(await clubState(t1), 'pending', 'B: the announcement reached a tab that is still pending'); const budget = await budgetOf(t1); g.release();
  await until(t1, () => document.body.dataset.identityChange === 'other', null, budget.requestTimeoutMs + budget.slackMs, 'B: the older tab reports the identity change without a focus event');
  assert.equal(await clubState(t1), 'none'); assert.equal(await t1.page.evaluate(() => window.FoodClubAuth.hasToken), false); assert.match(await meOf(t2), nameOf(5));
  await until(t1, () => document.body.dataset.sessionEnd === 'done', null, budget.endBudgetMs, 'B: the old session ended'); await dbNote('final', 1, 5);
  assert.equal((await newest(1)).state, 'REVOKED'); assert.equal((await newest(5)).state, 'ACTIVE'); await t1.ctx.close();
});

// C. hosted ordering: tab 2's sign-in is NOT awaited before tab 1's response is released (the original 12a did this by accident: its wait sat inside a comment). Either cookie may win; exactly one tab
// must stop, the other must stay signed in, and the server must agree with that tab, with no focus event and no reload.
scenario('12a unordered: whichever cookie wins, exactly one tab stops and the server agrees with the other', async () => {
  const t1 = await open('tab1'); const g = gate(); const held = await holdNext(t1, '/api/club-session', g);
  await signIn(t1, 1); await waitHeld(held, 1);
  const t2 = await tab(t1.ctx, 'tab2'); await signInOnApp(t2, 5); g.release(); const budget = await budgetOf(t1);
  const stopped = await Promise.race([t1, t2].map((t) => t.page.waitForFunction(() => document.body.dataset.identityChange === 'other', null, { timeout: budget.requestTimeoutMs + budget.slackMs * 2, polling: 'raf' }).then(() => t)))
    .catch(async () => assert.fail('C: neither tab reported the identity change; ' + JSON.stringify([await t1.page.evaluate(() => ({ ...document.body.dataset })), await t2.page.evaluate(() => ({ ...document.body.dataset }))])));
  const kept = stopped === t1 ? t2 : t1; const keptMember = stopped === t1 ? 5 : 1, stoppedMember = stopped === t1 ? 1 : 5; note('test', 'outcome', `tab ${stopped.label} stopped; member ${keptMember} survives`);
  await established(kept); assert.equal(await clubState(stopped), 'none'); assert.equal(await stopped.page.evaluate(() => window.FoodClubAuth.hasToken), false);
  assert.match(await meOf(kept), nameOf(keptMember)); assert.doesNotMatch(await meOf(kept), nameOf(stoppedMember));
  await until(stopped, () => document.body.dataset.sessionEnd === 'done', null, budget.endBudgetMs, 'C: the stopped tab ended its own session');
  assert.equal((await newest(stoppedMember)).state, 'REVOKED'); assert.equal((await newest(keptMember)).state, 'ACTIVE'); await t1.ctx.close();
});

// D. a hung session-end request: the old tab stays blocked from the first instant, the request is abandoned at its own bound, the end is retried on the documented schedule and reported as failed,
// and a new sign-in on the same page is not queued behind the hung request forever.
scenario('hung session end: protected actions stay blocked, the end is bounded and reported, a new sign-in proceeds', async () => {
  const t1 = await open('tab1', { clock: true });
  await signIn(t1, 6); await established(t1); const budget = await budgetOf(t1); const hung = await blackhole(t1, '/api/club-session-end');
  const t2 = await tab(t1.ctx, 'tab2'); await signInOnApp(t2, 7); await established(t2);
  await until(t1, () => document.body.dataset.identityChange === 'other', null, budget.requestTimeoutMs + budget.slackMs, 'D: the older tab reports the identity change');
  // blocked at once, while the end request is still hanging: the page sends the old credential nowhere except to end its own session
  const before = t1.log.requests.length; const refused = await t1.page.evaluate(async () => (await fetch('/api/member-orders', { cache: 'no-store' })).status);
  assert.equal(refused, 401, 'D: a protected request from the old tab is refused'); assert.equal(t1.log.requests.slice(before).filter((r) => r.path === '/api/member-orders' && r.bearer).length, 0, 'D: and carried no credential');
  assert.equal(await t1.page.evaluate(() => window.FoodClubAuth.hasToken), false);
  assert.equal(await t1.page.evaluate(() => document.body.dataset.sessionEnd), 'pending', 'D: the end is in flight, not yet reported as failed or done');
  // a person signs in again on this page while the end request still hangs. That open is queued behind the hung request and must proceed when the request is abandoned at its bound, not wait forever.
  await signInOnApp(t1, 2, { navigate: false }); await until(t1, () => document.body.dataset.clubSession === 'pending', null, 20000, 'D: the new sign-in is bridging');
  const waited = await runClockUntil(t1, () => document.body.dataset.clubSession === 'ok', null, budget.requestTimeoutMs + budget.slackMs, 250, 'D: the new sign-in is not stuck behind the hung end request');
  note('tab1', 'budget', `new sign-in established after ${waited} ms of page time behind the hung end request (bound ${budget.requestTimeoutMs} ms)`); assert.match(await meOf(t1), nameOf(2));
  // the page's own schedule for the old session: every attempt abandoned at requestTimeoutMs, retried after endDelaysMs, then reported as failed
  const spent = await runClockUntil(t1, () => document.body.dataset.sessionEnd === 'failed', null, budget.endBudgetMs, 250, 'D: the end reaches a terminal outcome');
  assert.equal(hung.n, budget.endDelaysMs.length + 1, `D: ${budget.endDelaysMs.length + 1} attempts were made, then the page stopped (made ${hung.n})`);
  note('tab1', 'budget', `terminal after ${spent + waited} ms of page time in total; budget ${budget.endBudgetMs} ms`); assert.ok(spent + waited <= budget.endBudgetMs, 'D: terminal within the declared budget');
  assert.equal(await clubState(t1), 'ok', 'D: the failure of the old session\'s end does not disturb the new session'); assert.match(await meOf(t1), nameOf(2));
  assert.equal((await newest(6)).state, 'ACTIVE', 'D: the server was never told (the request never completed), and the page reported that instead of claiming success'); await dbNote('final', 6, 7, 2);
  await t1.ctx.close();
});

// E. a hung club-session open: the page leaves 'pending' at the request bound instead of waiting forever, and a later sign-in is not stuck behind it.
scenario('hung bridge request: the page leaves pending at the request bound and reports unavailable', async () => {
  const t1 = await open('tab1', { clock: true }); const hung = await blackhole(t1, '/api/club-session');
  await signIn(t1, 8); await until(t1, () => document.body.dataset.clubSession === 'pending', null, 20000, 'E: bridging'); const budget = await budgetOf(t1);
  const spent = await runClockUntil(t1, () => document.body.dataset.clubSession === 'unavailable', null, budget.requestTimeoutMs * 2 + budget.retryDelayMs, 250, 'E: the open is abandoned');
  note('tab1', 'budget', `unavailable after ${spent} ms of page time; one request bound is ${budget.requestTimeoutMs} ms`); assert.ok(spent <= budget.requestTimeoutMs + budget.slackMs, 'E: abandoned at the request bound');
  assert.ok(hung.n >= 1); await t1.ctx.close();
});

// ---- session end: what counts as confirmation, and what the page does while it is not confirmed (F-I)
// Scripted answers for POST /api/club-session-end, one per attempt. 'pass' reaches the real server. Everything else is what a proxy, a gateway or the network can do instead of the server's own answer.
const endSteps = async (p, steps, fallthrough = 'pass') => { const seen = { n: 0, log: [], steps };
  await p.page.route('**/api/club-session-end', async (route) => {
    if (route.request().method() !== 'POST') return route.continue(); seen.n += 1; const step = steps.length ? steps.shift() : fallthrough; seen.log.push(typeof step === 'string' ? step : 'hold'); note(p.label, 'end-attempt', `${cid(route.request())} #${seen.n} ${typeof step === 'string' ? step : 'held'}`);
    if (step === 'pass') return route.continue();
    if (step === 'html404') return route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>Not Found</h1>' });
    if (step === 'json401') return route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"error":"UNAUTHORIZED"}' });
    if (step === 'html200') return route.fulfill({ status: 200, contentType: 'text/html', body: '<html>sign in to the proxy</html>' });
    if (step === 'json200') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":false}' });
    if (step === 'refused') return route.abort('connectionrefused');
    if (step === 'reset') return route.abort('connectionreset');
    if (step.hold) { await step.hold.wait; return route.continue(); }
    return route.continue(); });
  return seen; };
const endAll = (p) => p.page.evaluate(() => document.body.dataset.sessionEnd);
const BEARER_ENDS = new Set(['/api/club-session-end', '/api/member-session-end']);
// after an identity change, the old credential may travel only to the two end endpoints
const oldCredentialOnlyEnds = (t, since, why) => { const bad = t.log.requests.slice(since).filter((r) => r.bearer && !BEARER_ENDS.has(r.path)); assert.equal(bad.length, 0, `${why}: the old credential was sent to ${bad.map((r) => r.path).join(', ')}`); };
// a second tab signs in as another member after the first is established: the first stops and keeps its credential only to end its own session
const switched = async (label, oldN, newN, opts = {}) => {
  const t1 = await open('tab1', { clock: true }); await signIn(t1, oldN); await established(t1); const budget = await budgetOf(t1);
  const script = opts.steps ? await endSteps(t1, opts.steps, opts.fallthrough) : null;
  if (opts.memberEnd) await t1.page.route('**/api/member-session-end', (r) => r.request().method() === 'POST' ? r.fulfill(opts.memberEnd) : r.continue());
  const t2 = await tab(t1.ctx, 'tab2'); await signInOnApp(t2, newN); await established(t2);
  await until(t1, () => document.body.dataset.identityChange === 'other', null, budget.requestTimeoutMs + budget.slackMs, label + ': the older tab reports the identity change');
  const since = t1.log.requests.length;   // from here on: the identity check that found the change is behind us, and the old credential may be used for nothing but ending its own session
  assert.equal(await t1.page.evaluate(() => window.FoodClubAuth.hasToken), false, label + ': the old credential left the request path at once');
  return { t1, t2, budget, script, since };
};

// F. an end request is confirmed only by the server's own answer. A proxy 404, a gateway 401, a 200 that is not the server's {"ok":true}, a refused connection: none confirms, none is reported as done.
scenario('session end: a proxy 404, a gateway 401, a foreign 200, a refused connection never count as revoked; the failure is reported; one explicit retry over a lost connection then succeeds', async () => {
  const { t1, t2, budget, script, since } = await switched('F', 9, 10, { steps: ['html404', 'json401', 'html200', 'refused'], memberEnd: { status: 404, contentType: 'text/html', body: '<h1>Not Found</h1>' } });
  assert.equal((await t1.page.evaluate(async () => (await fetch('/api/member-orders', { cache: 'no-store' })).status)), 401, 'F: a protected request from the old tab is refused');
  const spent = await runClockUntil(t1, () => document.body.dataset.sessionEnd === 'failed', null, budget.endBudgetMs, 250, 'F: the end reaches a terminal outcome');
  assert.deepEqual(script.log, ['html404', 'json401', 'html200', 'refused'], 'F: each attempt met a different non-confirmation and the page tried again each time'); note('tab1', 'budget', `failed after ${spent} ms of page time; budget ${budget.endBudgetMs} ms`);
  assert.equal((await newest(9)).state, 'ACTIVE', 'F: nothing confirmed, nothing claimed: the server session is still ACTIVE');
  assert.equal((await newest(10)).state, 'ACTIVE', 'F: the other account\'s session is untouched'); assert.match(await meOf(t2), nameOf(10), 'F: and so is its cookie');
  await t1.page.click('#auth-chip'); await t1.page.getByText(/could not be confirmed as ended on the server/).waitFor(); const retry = t1.page.locator('#session-end-retry'); await retry.waitFor();
  // the explicit retry: the first attempt is lost on the wire, the second reaches the server (steps the first script has used up are replaced by this one)
  script.steps.push('reset'); await retry.click();
  await runClockUntil(t1, () => document.body.dataset.sessionEnd === 'done', null, budget.endBudgetMs, 250, 'F: the explicit retry completes');
  assert.equal((await newest(9)).state, 'REVOKED', 'F: now revoked, confirmed by the server\'s own answer'); assert.equal((await newest(10)).state, 'ACTIVE'); assert.match(await meOf(t2), nameOf(10));
  assert.equal(await t1.page.locator('#session-end-retry').count(), 0, 'F: nothing left to retry'); oldCredentialOnlyEnds(t1, since, 'F'); await dbNote('final', 9, 10); await t1.ctx.close();
});

// G. headers arrive, the body never does: the exchange is bounded as a whole, so the headers alone confirm nothing and the queue is released.
scenario('session end: a response whose body never completes is abandoned at the request bound and is not a confirmation', async () => {
  const t1 = await open('tab1', { clock: true });
  await t1.page.addInitScript(() => { const f = window.fetch.bind(window); window.__stall = false; window.fetch = (u, i) => (window.__stall && String(u).includes('/api/club-session-end'))
    ? Promise.resolve(new Response(new ReadableStream({ start(c) { i?.signal?.addEventListener('abort', () => c.error(new DOMException('Aborted', 'AbortError'))); } }), { status: 200, headers: { 'content-type': 'application/json' } })) : f(u, i); });
  await signIn(t1, 11); await established(t1); const budget = await budgetOf(t1); await t1.page.evaluate(() => { window.__stall = true; });
  const t2 = await tab(t1.ctx, 'tab2'); await signInOnApp(t2, 12); await established(t2);
  await until(t1, () => document.body.dataset.identityChange === 'other', null, budget.requestTimeoutMs + budget.slackMs, 'G: the older tab reports the identity change'); const since = t1.log.requests.length;
  const spent = await runClockUntil(t1, () => document.body.dataset.sessionEnd === 'retrying', null, budget.requestTimeoutMs + budget.slackMs, 250, 'G: the stalled attempt is abandoned');
  note('tab1', 'budget', `abandoned after ${spent} ms of page time (bound ${budget.requestTimeoutMs} ms)`); assert.ok(spent >= budget.requestTimeoutMs - 250, 'G: not abandoned before its bound'); assert.equal((await newest(11)).state, 'ACTIVE', 'G: a 200 header without the body confirmed nothing');
  await t1.page.evaluate(() => { window.__stall = false; });
  await runClockUntil(t1, () => document.body.dataset.sessionEnd === 'done', null, budget.endBudgetMs, 250, 'G: the next attempt completes'); assert.equal((await newest(11)).state, 'REVOKED'); assert.equal((await newest(12)).state, 'ACTIVE'); assert.match(await meOf(t2), nameOf(12));
  oldCredentialOnlyEnds(t1, since, 'G'); await t1.ctx.close();
});

// H. one end per credential at a time: repeated clicks and a timer firing during an attempt join it, they do not add requests.
scenario('session end: duplicate retry clicks and overlapping attempts produce one request at a time', async () => {
  const g = gate(); const { t1, t2, budget, script, since } = await switched('H', 13, 14, { steps: ['json401', 'json401', 'json401', 'json401', { hold: g }] });
  await runClockUntil(t1, () => document.body.dataset.sessionEnd === 'failed', null, budget.endBudgetMs, 250, 'H: failed after the documented attempts'); assert.equal(script.n, budget.endDelaysMs.length + 1);
  await t1.page.click('#auth-chip'); const retry = t1.page.locator('#session-end-retry'); await retry.waitFor();
  await retry.dblclick(); await t1.page.evaluate(() => document.getElementById('session-end-retry')?.click());   // three clicks on one button
  await t1.page.waitForFunction(() => document.body.dataset.sessionEnd === 'pending'); const before = script.n; await t1.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await t1.page.clock.runFor(budget.endDelaysMs[0] * 4);   // timers that could start another attempt come due while the first is held
  assert.equal(script.n, before, 'H: no second end request while the first is outstanding'); assert.equal(script.n, budget.endDelaysMs.length + 2, 'H: exactly one more request than the failed run made');
  g.release(); await runClockUntil(t1, () => document.body.dataset.sessionEnd === 'done', null, budget.endBudgetMs, 250, 'H: the single retry completes');
  assert.equal(script.n, budget.endDelaysMs.length + 2, 'H: still one'); assert.equal((await newest(13)).state, 'REVOKED'); assert.equal((await newest(14)).state, 'ACTIVE'); oldCredentialOnlyEnds(t1, since, 'H'); await t1.ctx.close();
});

// I. the honest limit: the retained credential lives in the page's memory. If the page is reloaded or closed before the end is confirmed, nothing remains to retry with.
scenario('session end: after a reload the unconfirmed session is not retried (documented limit), and the page does not claim otherwise', async () => {
  const { t1, budget, script } = await switched('I', 15, 16, { steps: ['json401', 'json401', 'json401', 'json401'] });
  await runClockUntil(t1, () => document.body.dataset.sessionEnd === 'failed', null, budget.endBudgetMs, 250, 'I: failed'); assert.equal((await newest(15)).state, 'ACTIVE');
  await t1.page.reload(); await t1.page.waitForFunction(() => document.body.dataset.authState === 'anonymous');
  assert.equal(await endAll(t1), undefined, 'I: a reloaded page reports no pending or failed end: it has no credential to retry with'); assert.equal(await t1.page.locator('#session-end-retry').count(), 0);
  assert.equal(script.n, budget.endDelaysMs.length + 1, 'I: and sends nothing more'); assert.equal((await newest(15)).state, 'ACTIVE', 'I: the old member session stays ACTIVE until its own expiry'); await t1.ctx.close();
});

let failed = 0;
try {
  for (const [name, fn] of scenarios) {
    trace = []; const t0 = Date.now();
    try { await fn(); ok(name); } catch (e) { failed += 1; console.log('not ok - ' + name); console.log('  ' + String(e.message).split('\n').join('\n  ')); console.log('  trace (redacted; ms since suite start):'); for (const l of trace) console.log('    ' + l); void t0; }
  }
} finally { await browser.close(); await h.close(); }
if (failed) { console.log(`member-session-ordering: FAILED: ${failed} of ${scenarios.length} scenarios failed`); process.exit(1); }
assert.equal(completed, scenarios.length);
console.log(`member-session-ordering: all ${completed} checks passed`);
